import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { openSession, type Session } from "@rift-legends/core";
import * as fc from "fast-check";
import { afterAll, describe, expect, it, vi } from "vitest";
import { lazy } from "../../core/test/lazy";
import {
	type CareerFile,
	type CareerLibrary,
	careerLibrary,
	recordOf,
	type Snapshot,
} from "../index";
import { arm, disarm, distinct, type Image } from "./crash";
import { add, content, label, meta, type Toy, toy } from "./toy";

// #975: a career survives a process killed at any point of creating it,
// saving a command, copying it each month, exporting it, restoring a copy and
// importing it. Every write the code makes is a crash point (see `crash.ts`):
// whatever the disk holds there must be a whole career (every fact, and a
// state that is their sum), one of those the operation could leave, and
// nothing a start of the app would not clean up. Real SQLite files.

vi.mock("node:sqlite", async (importOriginal) =>
	(await import("./crash")).hookSqlite(await importOriginal()),
);
vi.mock("node:fs", async (importOriginal) =>
	(await import("./crash")).hookFs(await importOriginal()),
);
vi.mock("node:fs/promises", async (importOriginal) =>
	(await import("./crash")).hookFsPromises(await importOriginal()),
);

/** Three days a season, from day 1 (#1429). */
const seasonOf = (day: number) => Math.floor((day - 1) / 3);
const FIRST_YEAR = 2026;

/**
 * A text of several pages that changes with the total in every one of them, so
 * a save writes its state over the last one, page by page (#2050).
 */
const pagesOf = (total: number) => `${total},`.repeat(6_000);

/**
 * A month every two days, so a save now and then starts a monthly copy. Each
 * day saves one series row, and the save that starts a season closes the last
 * one, whose rows move under its year (#1429).
 */
const monthly: Snapshot<Toy> = (state, previous) => ({
	state: JSON.stringify({
		total: state.total,
		day: state.day,
		pages: pagesOf(state.total),
	}),
	gameDate: `2026-${String(1 + Math.min(11, Math.floor(state.day / 2))).padStart(2, "0")}-01`,
	series: [
		{ id: `d-${state.day}`, record: JSON.stringify({ total: state.total }) },
	],
	...(previous && seasonOf(state.day) > seasonOf(previous.day)
		? { closedSeason: FIRST_YEAR + seasonOf(previous.day) }
		: {}),
});

/** What an image may hold, set by the model before each write it makes. */
interface Want {
	/** `c1` exists once its creation returned; before, it may be absent. */
	created: boolean;
	/** The positions the career may be at. */
	career: readonly number[];
	/** The positions of the file `out/c1.rlcareer`; none if never exported. */
	exported: readonly number[] | undefined;
	/** The first export returned: the file is there from then on. */
	exportDone: boolean;
	/** The first import (`c2`) and the positions it may have. */
	imported: readonly number[] | undefined;
	importDone: boolean;
}

const COPY = /^(safety|safety-migrate|month-\d{4}-(0[1-9]|1[0-2]))\.sqlite$/;

/** The facts and the state a career file holds, whole or `undefined`. */
function read(file: string) {
	// An export is gzipped (#981): it is read from a plain copy of its own.
	const bytes = readFileSync(file);
	const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
	const path = gzipped ? `${file}.plain` : file;
	if (gzipped) writeFileSync(path, gunzipSync(bytes));
	const db = new DatabaseSync(path);
	try {
		const check = db.prepare("PRAGMA quick_check").all();
		if (check.length !== 1 || check[0]?.quick_check !== "ok") return undefined;
		const facts = db
			.prepare("SELECT position, type, fact FROM facts ORDER BY position")
			.all();
		const saved = db.prepare("SELECT position, state FROM state").get();
		const series = db
			.prepare("SELECT id, record FROM series ORDER BY rowid")
			.all();
		return { facts, saved, series };
	} finally {
		db.close();
	}
}

/** Fails unless the file is a career whose state is the sum of its facts. */
function whole(path: string) {
	const found = read(path);
	expect(found, path).toBeDefined();
	if (!found?.saved) throw new Error("no state");
	const { facts, saved, series } = found;
	expect(facts.map(({ position }) => position)).toEqual(
		facts.map((_, index) => index),
	);
	expect(saved.position).toBe(facts.length);
	const state = JSON.parse(String(saved.state)) as Toy;
	const added = facts.filter(({ type }) => type === "toy.added");
	const last = added.at(-1);
	const total = last ? (JSON.parse(String(last.fact)) as Toy).total : 0;
	expect(state).toEqual({
		total,
		pages: pagesOf(total),
		day: facts.filter(({ type }) => type === "toy.dayEnded").length,
	});
	// A row a day, those of the closed seasons under their year (#1429).
	const season = seasonOf(state.day);
	expect(series).toEqual(
		added.map(({ fact }, index) => {
			const day = index + 1;
			const id = `d-${day}`;
			return {
				id: seasonOf(day) < season ? `${FIRST_YEAR + seasonOf(day)}:${id}` : id,
				record: JSON.stringify({
					total: (JSON.parse(String(fact)) as Toy).total,
				}),
			};
		}),
	);
	return facts.length;
}

/** The careers of an image, which `list` and `open` read as the app does. */
function checkCareers(dir: string, want: Want) {
	const careers = join(dir, "careers");
	const library = careerLibrary(careers);
	const listed = library.list();
	for (const entry of listed) {
		if (entry.status === "damaged" || entry.status === "unreadable") {
			expect.fail(`${entry.id} is listed but ${entry.status}`);
		}
		expect(entry.team).toBe(label.team);
		expect(entry.contentLabel).toBe(label.contentLabel);
		expect(entry.ironman).toBe(false);
		const allowed = entry.id === "c1" ? want.career : want.imported;
		expect(["c1", "c2"]).toContain(entry.id);
		expect(allowed, `${entry.id} should not exist yet`).toBeDefined();
		const store = library.open(entry.id);
		try {
			expect(allowed).toContain(store.load().position);
		} finally {
			store.close();
		}
		whole(join(careers, `${entry.id}.sqlite`));
	}
	const ids = listed.map(({ id }) => id);
	if (want.created) expect(ids).toContain("c1");
	if (want.importDone) expect(ids).toContain("c2");
	const c1 = listed.find(({ id }) => id === "c1");
	if (c1?.status === "ok") expect(c1.name).toBe(label.name);

	const copies = join(careers, "backups", "c1");
	for (const name of safeList(copies))
		if (COPY.test(name)) whole(join(copies, name));

	const out = join(dir, "out", "c1.rlcareer");
	const exported = safeList(join(dir, "out")).includes("c1.rlcareer");
	if (want.exported) {
		if (want.exportDone)
			expect(exported, "the exported file went missing").toBe(true);
		if (exported) expect(want.exported).toContain(whole(out));
	} else expect(exported).toBe(false);
}

const safeList = (dir: string) => {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
};

/**
 * An image read as it is and as the next start leaves it. Reading a career
 * checkpoints its log, so the start gets an untouched copy of the image.
 */
function checkImage({ dir, want }: Image<Want>) {
	const untouched = `${dir}-start`;
	cpSync(dir, untouched, { recursive: true });
	checkCareers(dir, want);
	checkRecovery(untouched, want);
}

/** Everything an app start sweeps away is gone after `removeLeftovers`. */
function checkRecovery(dir: string, want: Want) {
	const careers = join(dir, "careers");
	careerLibrary(careers).removeLeftovers();
	const left = readdirSync(careers, { recursive: true }).map(String);
	expect(left.filter((name) => /\.tmp|\.part/.test(name))).toEqual([]);
	// The export's plain copy, the size of the career, never stays in the
	// user's folder, which no start sweeps (#1366): only its gzip may.
	expect(
		safeList(join(dir, "out")).filter((name) => name.startsWith(".")),
	).toEqual(
		safeList(join(dir, "out")).filter((name) =>
			/^\.c1\.rlcareer\.[0-9a-f]{16}\.tmp$/.test(name),
		),
	);
	checkCareers(dir, want);
}

type Op =
	| { kind: "save"; n: number }
	| { kind: "reopen" }
	| { kind: "export" }
	| { kind: "restore"; pick: number }
	| { kind: "import" };

const op: fc.Arbitrary<Op> = fc.oneof(
	{
		weight: 4,
		arbitrary: fc
			.integer({ min: 1, max: 5 })
			.map((n) => ({ kind: "save" as const, n })),
	},
	{ weight: 1, arbitrary: fc.constant({ kind: "reopen" as const }) },
	{ weight: 2, arbitrary: fc.constant({ kind: "export" as const }) },
	{
		weight: 2,
		arbitrary: fc.nat(3).map((pick) => ({ kind: "restore" as const, pick })),
	},
	{ weight: 1, arbitrary: fc.constant({ kind: "import" as const }) },
);

/** Plays `ops`, with a crash image before every write, and returns them. */
async function play(root: string, ops: readonly Op[]) {
	const careers = join(root, "careers");
	const out = join(root, "out");
	mkdirSync(out);
	const library: CareerLibrary = careerLibrary(careers, () => new Date(0));
	const want: Want = {
		created: false,
		career: [],
		exported: undefined,
		exportDone: false,
		imported: undefined,
		importDone: false,
	};
	const into = mkdtempSync(join(tmpdir(), "rift-crash-"));
	arm(root, into, () => ({ ...want }));
	let images: Image<Want>[];
	try {
		const start = openSession(1, { total: 0, day: 0 });
		const first = toy.handle(start, add(start, 1)).session;
		want.career = [first.position];
		let file: CareerFile = library.create("c1", {
			meta,
			content,
			record: recordOf(first, monthly),
			label,
		});
		want.created = true;
		let session: Session<Toy> = first;
		const exportFile = join(out, "c1.rlcareer");

		for (const next of ops) {
			if (next.kind === "save") {
				const handled = toy.handle(session, add(session, next.n)).session;
				want.career = [session.position, handled.position];
				file.save(recordOf(handled, monthly, session.state));
				session = handled;
				want.career = [session.position];
				await file.backedUp();
			} else if (next.kind === "reopen") {
				file.close();
				file = library.open("c1");
			} else if (next.kind === "export") {
				want.exported = [...(want.exported ?? []), session.position];
				await library.export("c1", exportFile);
				want.exported = [session.position];
				want.exportDone = true;
			} else if (next.kind === "restore") {
				await file.backedUp();
				file.close();
				const copies = await library.backups("c1");
				const copy = copies[next.pick % Math.max(1, copies.length)];
				if (copy) {
					const copied = read(
						join(careers, "backups", "c1", `${copy.copy}.sqlite`),
					);
					want.career = [session.position, Number(copied?.saved?.position)];
					await library.restore("c1", copy.copy);
				}
				file = library.open("c1");
				const loaded = file.load();
				session = {
					id: 1,
					position: loaded.position,
					state: JSON.parse(loaded.state) as Toy,
					last: loaded.last,
				};
				want.career = [session.position];
			} else if (want.exported && want.imported === undefined) {
				want.imported = want.exported;
				await library.import("c2", exportFile);
				want.importDone = true;
			}
		}
		file.close();
		// The safety copy of a restore is compressed after it (#1452).
		await library.settled();
		images = disarm<Want>();
	} catch (error) {
		disarm();
		throw error;
	}
	return { images, into };
}

describe("a career killed at any write (#975)", () => {
	it("is whole, or absent, wherever the process dies", async () => {
		let points = 0;
		await fc.assert(
			fc.property(fc.array(op, { minLength: 1, maxLength: 8 }), async (ops) => {
				const root = mkdtempSync(join(tmpdir(), "rift-crash-run-"));
				let into: string | undefined;
				try {
					const played = await play(root, ops);
					into = played.into;
					for (const image of distinct(played.images)) checkImage(image);
					points += played.images.length;
					expect(played.images.length).toBeGreaterThan(0);
				} finally {
					await rm(root, { recursive: true, force: true, maxRetries: 10 });
					if (into)
						await rm(into, { recursive: true, force: true, maxRetries: 10 });
				}
			}),
			{ numRuns: 6 },
		);
		expect(points).toBeGreaterThan(100);
	}, 120_000);

	// #975: `connect` created `c1.sqlite` empty before the transaction that
	// fills it, so a process killed in between left a listed, damaged career.
	it("lists no damaged career when it dies while creating", async () => {
		const root = mkdtempSync(join(tmpdir(), "rift-crash-run-"));
		let into: string | undefined;
		try {
			const played = await play(root, []);
			into = played.into;
			for (const { dir, want } of distinct(played.images))
				if (!want.created) checkRecovery(dir, want);
		} finally {
			await rm(root, { recursive: true, force: true, maxRetries: 10 });
			if (into)
				await rm(into, { recursive: true, force: true, maxRetries: 10 });
		}
	});

	// #1452: a copy is compressed, checked and only then takes the place of
	// another, and a restore unpacks one before it touches the career.
	it("keeps every copy it had, and the career, while copies are packed and unpacked", async () => {
		const root = mkdtempSync(join(tmpdir(), "rift-crash-run-"));
		const into = mkdtempSync(join(tmpdir(), "rift-crash-"));
		try {
			const careers = join(root, "careers");
			const copyIn = (dir: string, name: string) =>
				join(dir, "careers", "backups", "c1", `${name}.sqlite`);
			const library = careerLibrary(careers, () => new Date(0));
			const start = openSession(1, { total: 0, day: 0 });
			let session = toy.handle(start, add(start, 1)).session;
			const store = library.create("c1", {
				meta,
				content,
				record: recordOf(session, monthly),
				label,
			});
			const positions = [session.position];
			for (let day = 0; day < 4; day++) {
				const { session: next } = toy.handle(session, add(session, 1));
				store.save(recordOf(next, monthly, session.state));
				await store.backedUp();
				session = next;
				positions.push(session.position);
			}
			store.close();
			const months = (await library.backups("c1")).map(({ copy }) => copy);
			expect(months).toHaveLength(2);
			// As a build before #1452 wrote it.
			const old = copyIn(root, months[0] ?? "");
			writeFileSync(old, gunzipSync(readFileSync(old)));
			const older = new DatabaseSync(join(careers, "c1.sqlite"));
			older.exec("UPDATE meta SET sim_version = sim_version - 1");
			older.close();

			let safe: string[] = [];
			arm(root, into, () => ({ safe: [...safe] }));
			library.open("c1").close();
			await library.settled();
			safe = ["safety-migrate"];
			for (const copy of [...months, "safety"]) {
				await library.restore("c1", copy);
				await library.settled();
				safe = ["safety-migrate", "safety"];
			}
			const images = distinct(disarm<{ safe: string[] }>());
			expect(images.length).toBeGreaterThan(20);
			for (const { dir, want } of images) {
				careerLibrary(join(dir, "careers")).removeLeftovers();
				for (const copy of [...months, ...want.safe])
					expect(positions).toContain(whole(copyIn(dir, copy)));
				const again = careerLibrary(join(dir, "careers"));
				expect(again.list().map(({ status }) => status)).toEqual(["ok"]);
				expect(positions).toContain(whole(join(dir, "careers", "c1.sqlite")));
				expect((await again.backups("c1")).map(({ copy }) => copy)).toEqual(
					expect.arrayContaining([...months, ...want.safe]),
				);
			}
		} finally {
			disarm();
			for (const dir of [root, into])
				await rm(dir, { recursive: true, force: true, maxRetries: 10 });
		}
	}, 120_000);

	// #1429: the save that starts day 4 closes the first season, and its rows
	// move under 2026 in the same transaction as its facts and its state. One
	// career for both tests, which share out its crash points (#1950).
	describe("the rows of a closed season are whole wherever the process dies", () => {
		const dirs: string[] = [];
		const closing = lazy(async () => {
			const root = mkdtempSync(join(tmpdir(), "rift-crash-run-"));
			dirs.push(root);
			const saves = [1, 2, 3, 4].map((n) => ({ kind: "save" as const, n }));
			const { images, into } = await play(root, [
				...saves,
				{ kind: "export" },
				{ kind: "import" },
				{ kind: "save", n: 1 },
			]);
			dirs.push(into);
			return { root, images };
		});
		afterAll(async () => {
			for (const dir of dirs)
				await rm(dir, { recursive: true, force: true, maxRetries: 10 });
		});

		it("while the season is played and closed", async () => {
			const images = (await closing()).images.filter((i) => !i.want.exported);
			// The save from day 3 to day 4, two facts a day, closes the season.
			expect(images.map(({ want }) => want.career)).toContainEqual([6, 8]);
			for (const image of distinct(images)) checkImage(image);
		});

		it("while it is exported, imported and played on", async () => {
			const { root, images } = await closing();
			const later = images.filter(({ want }) => want.exported);
			expect(later.some(({ want }) => want.importDone)).toBe(true);
			for (const image of distinct(later)) checkImage(image);
			const closed = read(join(root, "out", "c1.rlcareer"))?.series;
			expect(closed?.map(({ id }) => id)).toEqual([
				"2026:d-1",
				"2026:d-2",
				"2026:d-3",
				"d-4",
				"d-5",
			]);
		});
	});
});
