import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Session, SIM_VERSION } from "@rift-legends/core";
import { describe, expect, it, vi } from "vitest";
import { monthlyCopies } from "../backups";
import {
	type CareerFile,
	careerLibrary,
	openCareer,
	persistCommand,
	SCHEMA_VERSION,
} from "../index";
import * as snapshots from "../snapshot";
import {
	add,
	firstCareer,
	label,
	peek,
	storedFacts,
	type Toy,
	tempDir,
	toy,
	unpackInPlace,
} from "./toy";

// Plan 28, B1 to B3 (#808): a copy of the career at the start of each month
// of the game, the last 3 kept, and a safety copy before a build replaces the
// career's file (a migration or a simulation upgrade). The game's month comes
// from the date the career's module saves, never from the host's clock.

const root = tempDir();
const folder = () => join(root(), "careers");
const file = (id: string) => join(folder(), `${id}.sqlite`);
const backups = (id: string) => join(folder(), "backups", id);

/** The files of a career's backups folder, or none. */
const copiesOf = (id: string) =>
	existsSync(backups(id)) ? readdirSync(backups(id)).sort() : [];

const library = (onCopyError?: (error: unknown) => void) =>
	careerLibrary(folder(), () => new Date(Date.UTC(2026, 11, 1)), onCopyError);

/** A new career on 2 January 2026 (the toy's first day), open. */
const created = (careers = library(), id = "c1") => {
	const { session, career } = firstCareer();
	return { store: careers.create(id, { ...career, label }), session };
};

/** Plays one toy day per date: each command saves that game date. */
const play = (
	store: CareerFile,
	from: Session<Toy>,
	...dates: readonly string[]
) => {
	let session = from;
	for (const gameDate of dates)
		session = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 1),
			(state) => ({
				state: JSON.stringify(state),
				gameDate,
			}),
		).session;
	return session;
};

// Wait for the worker's bytes, not the disk write. Otherwise the next save
// can time out waiting for a worker that hasn't been scheduled yet (#1562).
const crossMonth = async (
	store: CareerFile,
	from: Session<Toy>,
	date: string,
) => {
	using pin = vi.spyOn(snapshots, "pinCopy");
	const crossed = play(store, from, date);
	const call = pin.mock.results[0];
	if (call?.type !== "return") throw new Error("Expected a monthly snapshot");
	const snapshot = await call.value.result;
	if (!snapshot) throw new Error("Unexpected cancellation");
	if ("error" in snapshot) throw snapshot.error;
	expect(store.copyStatus().copying).toBe(true);
	return crossed;
};

const setMeta = (id: string, sql: string) => {
	const db = new DatabaseSync(file(id));
	db.exec(sql);
	db.close();
};

const quickCheck = (path: string) =>
	peek(path, (db) => db.prepare("PRAGMA quick_check").all());

const metaOf = (path: string) =>
	peek(path, (db) =>
		db.prepare("SELECT schema_version, sim_version, game_date FROM meta").get(),
	);

/** Every table of a file, with its SQL and its rows. */
const contents = (path: string) =>
	peek(path, (db) =>
		db
			.prepare(
				"SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name",
			)
			.all()
			.map(({ name, sql }) => ({
				sql,
				rows: db.prepare(`SELECT * FROM "${String(name)}" ORDER BY 1`).all(),
			})),
	);

describe("monthly copies (B1)", () => {
	it("serializes the pinned SQLite read after another connection saves", () => {
		const { store, session } = created();
		const pinned = play(store, session, "2026-01-30");
		const reader = new DatabaseSync(file("c1"), { readOnly: true });
		try {
			reader.exec("BEGIN");
			reader.prepare("SELECT id FROM meta").get();
			play(store, pinned, "2026-01-31");
			const copy = join(root(), "snapshot.sqlite");
			writeFileSync(copy, reader.serialize());
			expect(storedFacts(copy)).toHaveLength(pinned.position);
		} finally {
			reader.close();
			store.close();
		}
	});

	it("copies the career after the command that reaches a new month", async () => {
		const { store, session } = created();
		const next = play(store, session, "2026-01-15", "2026-01-31");
		await store.backedUp();
		expect(copiesOf("c1")).toEqual([]);

		play(store, next, "2026-02-01");
		await store.backedUp();
		store.close();
		expect(copiesOf("c1")).toEqual(["month-2026-02.sqlite"]);
		expect(metaOf(join(backups("c1"), "month-2026-02.sqlite"))).toEqual(
			expect.objectContaining({ game_date: "2026-02-01" }),
		);
	});

	it("copies day 1 even when day 2 is saved before the copy finishes", async () => {
		const { store, session } = created();
		const crossed = await crossMonth(store, session, "2026-02-01");
		play(store, crossed, "2026-02-02");
		expect(store.copyStatus().copying).toBe(true);
		await store.backedUp();
		store.close();
		expect(metaOf(join(backups("c1"), "month-2026-02.sqlite"))).toEqual(
			expect.objectContaining({ game_date: "2026-02-01" }),
		);
	});

	it("keeps the complete state of each month crossing during consecutive saves", async () => {
		const { store, session } = created();
		const february = await crossMonth(store, session, "2026-02-01");
		const skipped = play(store, february, "2026-02-02", "2026-02-03");
		const march = await crossMonth(store, skipped, "2026-03-01");
		play(store, march, "2026-03-02", "2026-03-03");
		await store.backedUp();
		store.close();

		for (const [month, crossing] of [
			["2026-02", february],
			["2026-03", march],
		] as const) {
			const path = join(backups("c1"), `month-${month}.sqlite`);
			unpackInPlace(path);
			expect(metaOf(path)).toEqual(
				expect.objectContaining({ game_date: `${month}-01` }),
			);
			const copy = openCareer(path);
			try {
				expect(copy.load()).toMatchObject({
					position: crossing.position,
					state: JSON.stringify(crossing.state),
				});
			} finally {
				copy.close();
			}
		}
	});

	it("makes one copy, at the end, when one command crosses two months", async () => {
		const { store, session } = created();
		play(store, session, "2026-04-02");
		await store.backedUp();
		store.close();
		expect(copiesOf("c1")).toEqual(["month-2026-04.sqlite"]);
	});

	it("keeps the last 3 copies: the fourth deletes the oldest", async () => {
		const { store, session } = created();
		let next = session;
		for (const date of ["2026-02-01", "2026-03-01", "2026-04-01"]) {
			next = play(store, next, date);
			await store.backedUp();
		}
		expect(copiesOf("c1")).toEqual([
			"month-2026-02.sqlite",
			"month-2026-03.sqlite",
			"month-2026-04.sqlite",
		]);

		play(store, next, "2026-05-01");
		await store.backedUp();
		store.close();
		expect(copiesOf("c1")).toEqual([
			"month-2026-03.sqlite",
			"month-2026-04.sqlite",
			"month-2026-05.sqlite",
		]);
	});

	it("starts from the month a reopened career had reached", async () => {
		const careers = library();
		const { store, session } = created(careers);
		const next = play(store, session, "2026-02-01");
		await store.backedUp();
		store.close();

		const reopened = careers.open("c1");
		const later = play(reopened, next, "2026-02-20");
		await reopened.backedUp();
		expect(copiesOf("c1")).toEqual(["month-2026-02.sqlite"]);

		play(reopened, later, "2026-03-01");
		await reopened.backedUp();
		reopened.close();
		expect(copiesOf("c1")).toEqual([
			"month-2026-02.sqlite",
			"month-2026-03.sqlite",
		]);
	});

	it("drops the copy of a career closed while it copies, with no error", async () => {
		const errors: unknown[] = [];
		const { store, session } = created(library((e) => errors.push(e)));
		play(store, session, "2026-02-01");
		store.close();
		await store.backedUp();
		expect(errors).toEqual([]);
		expect(copiesOf("c1")).toEqual([]);
	});

	it("keeps the command when a copy fails, leaves no half copy and reports it", async () => {
		const errors: unknown[] = [];
		const { store, session } = created(library((error) => errors.push(error)));
		// A file where the backups folder goes: the copy cannot be written.
		mkdirSync(join(folder(), "backups"));
		writeFileSync(backups("c1"), "x");

		const next = play(store, session, "2026-02-01");
		await store.backedUp();
		expect(errors).toHaveLength(1);
		expect(store.load().position).toBe(next.position);
		store.close();
		expect(readFileSync(backups("c1"), "utf8")).toBe("x");
	});

	// #1367: the failure went only to the log, so the player believed there
	// were copies. The career says why its last copy failed until one is made.
	it("says while a copy is written, and nothing for a failure that is not the disk's", async () => {
		const errors: unknown[] = [];
		const { store, session } = created(library((error) => errors.push(error)));
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		// A file where the backups folder goes: a failure with no disk reason.
		mkdirSync(join(folder(), "backups"));
		writeFileSync(backups("c1"), "x");

		play(store, session, "2026-02-01");
		expect(store.copyStatus().copying).toBe(true);
		await store.backedUp();
		expect(errors).toHaveLength(1);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		store.close();
	});

	/** Monthly copies whose copy `answers` in turn: an error throws, else it writes. */
	const copiesAnswering = (...answers: (Error | "ok")[]) => {
		const { store: real } = created();
		const errors: unknown[] = [];
		const copies = monthlyCopies(
			backups("c1"),
			() => ({
				result: (async () => {
					const answer = answers.shift() ?? "ok";
					if (answer !== "ok") return { error: answer };
					return snapshots.snapshot(file("c1"));
				})(),
				beforeSave: () => {},
				close: () => {},
			}),
			"2026-01-02",
			(error) => errors.push(error),
		);
		return { copies, errors, close: () => real.close() };
	};
	const failing = (fields: object) =>
		Object.assign(new Error("copy failed"), fields);
	const full = failing({ code: "ENOSPC" });
	// SQLite's BUSY: another connection held the career too long (#1413).
	const busy = failing({ code: "ERR_SQLITE_ERROR", errcode: 5 });

	it("says why the last copy failed on the disk, until one is made", async () => {
		const { copies, close } = copiesAnswering(full, "ok");
		copies.saved("2026-02-01");
		await copies.settled();
		expect(copies.status()).toEqual({ copying: false, failed: "disk-full" });
		copies.saved("2026-03-01");
		await copies.settled();
		expect(copies.status()).toEqual({ copying: false, failed: null });
		close();
	});

	// #1413: a busy career or an error with no disk reason is retried next
	// month, and the player is not told about it.
	it.each([
		["busy", busy],
		["unknown", new Error("something else")],
	])(
		"tells the player nothing for a %s error, which still goes to the log",
		async (_case, error) => {
			const { copies, errors, close } = copiesAnswering(error);
			copies.saved("2026-02-01");
			await copies.settled();
			expect(errors).toEqual([error]);
			expect(copies.status()).toEqual({ copying: false, failed: null });
			close();
		},
	);

	it("keeps the disk's reason through a later busy copy", async () => {
		const { copies, close } = copiesAnswering(full, busy);
		copies.saved("2026-02-01");
		copies.saved("2026-03-01");
		await copies.settled();
		expect(copies.status()).toEqual({ copying: false, failed: "disk-full" });
		close();
	});
});

describe("a copy is the career (B3)", () => {
	it("passes quick_check and holds the facts, state and series it had", async () => {
		const { store, session } = created();
		play(store, session, "2026-01-20", "2026-02-01");
		await store.backedUp();
		const copy = join(backups("c1"), "month-2026-02.sqlite");

		expect(quickCheck(copy)).toEqual([{ quick_check: "ok" }]);
		expect(storedFacts(copy)).toEqual(storedFacts(file("c1")));
		unpackInPlace(copy);
		const reopened = openCareer(copy);
		expect(reopened.load()).toEqual(store.load());
		reopened.close();
		store.close();
	});
});

describe("a safety copy before replacing the file (B2)", () => {
	// Named apart from the copy before a restore, which it must not replace (#809).
	const frozen = join(import.meta.dirname, "fixtures", "schema-v1.sql");
	const safety = (id: string) => join(backups(id), "safety-migrate.sqlite");

	/** The frozen v1 career at `careers/<id>.sqlite`. */
	const v1 = (id: string, sql = "") => {
		mkdirSync(folder(), { recursive: true });
		const db = new DatabaseSync(file(id));
		db.exec(readFileSync(frozen, "utf8"));
		db.exec(sql);
		db.close();
	};

	it("copies a career of an earlier schema before migrating it", () => {
		v1("old");
		const before = storedFacts(file("old"));
		library().open("old").close();

		expect(copiesOf("old")).toEqual(["safety-migrate.sqlite"]);
		expect(quickCheck(safety("old"))).toEqual([{ quick_check: "ok" }]);
		expect(metaOf(safety("old"))).toEqual(
			expect.objectContaining({ schema_version: 1 }),
		);
		expect(storedFacts(safety("old"))).toEqual(before);
		expect(metaOf(file("old"))).toEqual(
			expect.objectContaining({ schema_version: SCHEMA_VERSION }),
		);
	});

	it("keeps the copy it had when the career turns out damaged", () => {
		v1("old");
		library().open("old").close();
		const good = readFileSync(safety("old"));
		rmSync(file("old"));
		v1("old", "UPDATE state SET state = '{'");
		const before = contents(file("old"));

		expect(() => library().open("old")).toThrow(/career-damaged/);
		expect(contents(file("old"))).toEqual(before);
		expect(copiesOf("old")).toEqual(["safety-migrate.sqlite"]);
		expect(readFileSync(safety("old")).equals(good)).toBe(true);
	});

	it("publishes no copy of a career that only its reader refuses", () => {
		v1("old");
		const refuse = () => {
			throw new Error("refused");
		};
		expect(() => library().open("old", refuse)).toThrow(/refused/);
		expect(copiesOf("old")).toEqual([]);
	});

	it("keeps the copy it had when a restore would refuse the new one", () => {
		const careers = library();
		created(careers).store.close();
		const older = `UPDATE meta SET sim_version = ${SIM_VERSION - 1}`;
		setMeta("c1", older);
		careers.open("c1").close();
		const good = readFileSync(safety("c1"));
		// Nobody reads that fact, so the career still opens.
		setMeta("c1", `${older}; UPDATE facts SET fact = '{' WHERE position = 0`);
		careers.open("c1").close();
		expect(readFileSync(safety("c1")).equals(good)).toBe(true);
	});

	it("copies even a career a restore would refuse if it has no other", () => {
		const careers = library();
		created(careers).store.close();
		setMeta(
			"c1",
			`UPDATE meta SET sim_version = ${SIM_VERSION - 1};
			UPDATE facts SET fact = '{' WHERE position = 0`,
		);
		careers.open("c1").close();
		expect(copiesOf("c1")).toEqual(["safety-migrate.sqlite"]);
	});

	it("does not migrate a career whose copy cannot be published", () => {
		v1("old");
		// A folder in the copy's place: the rename onto it fails.
		mkdirSync(join(safety("old"), "taken"), { recursive: true });
		const before = contents(file("old"));

		expect(() => library().open("old")).toThrow();
		expect(contents(file("old"))).toEqual(before);
		expect(copiesOf("old")).toEqual(["safety-migrate.sqlite"]);
	});

	it("leaves the career as it was, with no copy, when the migration fails", () => {
		// The v2 migration adds `team`: a meta that already has it fails it.
		v1("old", "ALTER TABLE meta ADD COLUMN team TEXT NOT NULL DEFAULT ''");
		const before = contents(file("old"));

		expect(() => library().open("old")).toThrow(/team/);
		expect(contents(file("old"))).toEqual(before);
		expect(copiesOf("old")).toEqual([]);
	});

	it("copies a career saved with an earlier simulation before it is upgraded", () => {
		const careers = library();
		created(careers).store.close();
		setMeta("c1", `UPDATE meta SET sim_version = ${SIM_VERSION - 1}`);

		careers.open("c1").close();
		expect(copiesOf("c1")).toEqual(["safety-migrate.sqlite"]);
		expect(metaOf(safety("c1"))).toEqual(
			expect.objectContaining({ sim_version: SIM_VERSION - 1 }),
		);
	});

	it("keeps only the last safety copy, apart from the monthly ones", async () => {
		const careers = library();
		const { store, session } = created(careers);
		let next = session;
		for (const date of ["2026-02-01", "2026-03-01", "2026-04-01"]) {
			next = play(store, next, date);
			await store.backedUp();
		}
		store.close();
		// Saves keep the older rules: each opening would upgrade them.
		setMeta("c1", `UPDATE meta SET sim_version = ${SIM_VERSION - 1}`);
		const first = careers.open("c1");
		next = play(first, next, "2026-04-10");
		first.close();
		const second = careers.open("c1");
		play(second, next, "2026-05-01");
		await second.backedUp();
		second.close();

		expect(copiesOf("c1")).toEqual([
			"month-2026-03.sqlite",
			"month-2026-04.sqlite",
			"month-2026-05.sqlite",
			"safety-migrate.sqlite",
		]);
		// The safety copy is the career as the last opening found it.
		expect(metaOf(safety("c1"))).toEqual(
			expect.objectContaining({ game_date: "2026-04-10" }),
		);
	});

	it("leaves a file it did not write, even with a temporary's name (#973)", () => {
		v1("old");
		mkdirSync(backups("old"), { recursive: true });
		writeFileSync(join(backups("old"), "safety.sqlite.part"), "not ours");
		library().open("old").close();
		// Opening to migrate makes the `safety-migrate` copy (#809).
		expect(copiesOf("old")).toEqual([
			"safety-migrate.sqlite",
			"safety.sqlite.part",
		]);
		expect(
			readFileSync(join(backups("old"), "safety.sqlite.part"), "utf8"),
		).toBe("not ours");
	});

	it("makes no copy of a career that opening does not replace", () => {
		const careers = library();
		created(careers).store.close();
		careers.open("c1").close();
		expect(copiesOf("c1")).toEqual([]);
	});

	it("makes no copy of a career it refuses to open", () => {
		const careers = library();
		created(careers).store.close();
		setMeta("c1", `UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`);
		expect(() => careers.open("c1")).toThrow(/career-too-new/);
		expect(existsSync(join(folder(), "backups"))).toBe(false);
	});
});
