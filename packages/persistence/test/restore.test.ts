import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	truncateSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { type Session, SIM_VERSION } from "@rift-legends/core";
import { describe, expect, it, vi } from "vitest";
import {
	type CareerFile,
	CareerFileError,
	type CareerStore,
	careerLibrary,
	openCareer,
	persistCommand,
	SCHEMA_VERSION,
} from "../index";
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

// Plan 28, B4 and B5 (#809): the copies of a career, restoring one in the
// career's place with the career kept as the safety copy, and ironman, which
// only restores the last copy of a damaged career.

const root = tempDir();
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return { ...fs, renameSync: vi.fn(fs.renameSync) };
});

const folder = () => join(root(), "careers");
const file = (id: string) => join(folder(), `${id}.sqlite`);
const backups = (id: string) => join(folder(), "backups", id);
const copyFile = (id: string, copy: string) =>
	join(backups(id), `${copy}.sqlite`);

const library = () =>
	careerLibrary(folder(), () => new Date(Date.UTC(2026, 11, 1)));

/** A new career on 2 January 2026 (the toy's first day), open. */
const created = (careers = library(), { id = "c1", ironman = false } = {}) => {
	const { session, career } = firstCareer();
	return {
		careers,
		store: careers.create(id, { ...career, label: { ...label, ironman } }),
		session,
	};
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
			(state) => ({ state: JSON.stringify(state), gameDate }),
		).session;
	return session;
};

/** Plays the first day of each month, each once the copy of the last is written. */
const playMonths = async (
	store: CareerFile,
	from: Session<Toy>,
	...months: readonly string[]
) => {
	let session = from;
	for (const month of months) {
		session = play(store, session, `2026-${month}-01`);
		await store.backedUp();
	}
};

/**
 * A closed career with copies of February and March, the career itself on
 * 10 March. Each copy is written one day after the previous one.
 */
const withCopies = async (options: { id?: string; ironman?: boolean } = {}) => {
	const { careers, store, session } = created(library(), options);
	let next = play(store, session, "2026-02-01");
	await store.backedUp();
	next = play(store, next, "2026-03-01");
	await store.backedUp();
	next = play(store, next, "2026-03-10");
	store.close();
	const id = options.id ?? "c1";
	written(id, "month-2026-02", "2026-11-20T10:00:00.000Z");
	written(id, "month-2026-03", "2026-11-21T10:00:00.000Z");
	return { careers, id, session: next };
};

/**
 * Lets the copy a save asked for start, as the host's next message would;
 * the career may then close while the copy is still being written.
 */
const started = () => Promise.resolve();

/** Sets when a copy was written. */
const written = (id: string, copy: string, iso: string) => {
	const time = new Date(iso);
	utimesSync(copyFile(id, copy), time, time);
};

const gameDateOf = (path: string) =>
	peek(path, (db) => db.prepare("SELECT game_date FROM meta").get())?.game_date;

const codeOf = async (run: () => unknown) => {
	try {
		await run();
	} catch (error) {
		if (error instanceof CareerFileError) return error.code;
		throw error;
	}
	throw new Error("It did not refuse");
};

/** Removes the first fact of the career at `path`, as damage would. */
const withGap = (path: string) => {
	const db = new DatabaseSync(path);
	db.exec("DELETE FROM facts WHERE position = 0");
	db.close();
};

/** Locks career `id` as a program holding it would, readers too; returns the release. */
const lockCareer = (id: string) => {
	const holder = new DatabaseSync(file(id));
	holder.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
	return () => {
		holder.exec("COMMIT");
		holder.close();
	};
};

/** The error SQLite throws when another connection holds the career. */
const lockError = () =>
	Object.assign(new Error("database is locked"), {
		code: "ERR_SQLITE_ERROR",
		errcode: 5,
	});

/** Replaces the closed career at `path` with the frozen career of the schema before this one. */
const asFrozen = (path: string, { ironman }: { ironman: boolean }) => {
	rmSync(path);
	const frozen = join(
		import.meta.dirname,
		"fixtures",
		`schema-v${SCHEMA_VERSION - 1}.sql`,
	);
	const db = new DatabaseSync(path);
	db.exec(readFileSync(frozen, "utf8"));
	db.prepare("UPDATE meta SET ironman = ?").run(ironman ? 1 : 0);
	db.close();
};

/** Every file under the careers folder with its bytes. */
const bytes = () =>
	readdirSync(folder(), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => [
			join(entry.parentPath, entry.name),
			readFileSync(join(entry.parentPath, entry.name)).toString("base64"),
		])
		.sort(([a = ""], [b = ""]) => a.localeCompare(b));

describe("the copies of a career (B4)", () => {
	it("lists the monthly and safety copies, the last written first, with their game date", async () => {
		const { careers } = await withCopies();
		// The career has this build's rules: its safety copy is made by hand.
		writeFileSync(copyFile("c1", "safety"), readFileSync(file("c1")));
		written("c1", "safety", "2026-11-22T08:30:00.000Z");

		expect(await careers.backups("c1")).toEqual([
			{
				copy: "safety",
				gameDate: "2026-03-10",
				savedAt: "2026-11-22T08:30:00.000Z",
			},
			{
				copy: "month-2026-03",
				gameDate: "2026-03-01",
				savedAt: "2026-11-21T10:00:00.000Z",
			},
			{
				copy: "month-2026-02",
				gameDate: "2026-02-01",
				savedAt: "2026-11-20T10:00:00.000Z",
			},
		]);
	});

	it("leaves out half-written copies, other files and copies it cannot read", async () => {
		const { careers } = await withCopies();
		writeFileSync(join(backups("c1"), "month-2026-04.sqlite.part"), "x");
		writeFileSync(join(backups("c1"), "notes.txt"), "x");
		writeFileSync(copyFile("c1", "month-2026-01"), "not a copy");
		expect((await careers.backups("c1")).map(({ copy }) => copy)).toEqual([
			"month-2026-03",
			"month-2026-02",
		]);
	});

	it("lists no copies of a career that has none", async () => {
		const { careers, store } = created();
		store.close();
		expect(await careers.backups("c1")).toEqual([]);
	});

	it.each(["missing", "../c1", "c1/../c1", ""])(
		"does not know the career %j",
		async (id) => {
			await withCopies();
			expect(await codeOf(() => library().backups(id))).toBe("unknown-career");
		},
	);

	it("tells how many copies a damaged career has", async () => {
		const { careers } = await withCopies();
		writeFileSync(file("c1"), "not a career any more");
		created(careers, { id: "c2" }).store.close();
		writeFileSync(file("c2"), "not a career either");
		expect(
			careers.list().map((entry) => ({
				id: entry.id,
				copies: "copies" in entry ? entry.copies : undefined,
			})),
		).toEqual([
			{ id: "c1", copies: 2 },
			{ id: "c2", copies: 0 },
		]);
	});
});

describe("restoring a copy (B4)", () => {
	it("puts the copy in the career's place and keeps the career as the safety copy", async () => {
		const { careers } = await withCopies();
		const before = storedFacts(file("c1"));
		const copied = storedFacts(copyFile("c1", "month-2026-02"));

		await careers.restore("c1", "month-2026-02");

		expect(gameDateOf(file("c1"))).toBe("2026-02-01");
		expect(storedFacts(file("c1"))).toEqual(copied);
		expect(storedFacts(copyFile("c1", "safety"))).toEqual(before);
		expect(gameDateOf(copyFile("c1", "safety"))).toBe("2026-03-10");
		// The copy stays, and the restored career opens and plays on.
		expect((await careers.backups("c1")).map(({ copy }) => copy)).toContain(
			"month-2026-02",
		);
		const reopened = careers.open("c1");
		expect(reopened.load().position).toBe(copied.length);
		reopened.close();
	});

	it("undoes a restore by restoring the safety copy", async () => {
		const { careers } = await withCopies();
		const before = storedFacts(file("c1"));
		await careers.restore("c1", "month-2026-02");
		await careers.restore("c1", "safety");
		expect(storedFacts(file("c1"))).toEqual(before);
		expect(gameDateOf(copyFile("c1", "safety"))).toBe("2026-02-01");
	});

	it.each([
		["safety", false],
		["month-2026-03", false],
		["safety", true],
	] as const)(
		"keeps both recovery points when the final rename restoring %s fails (persistent error: %s)",
		async (copy, persistent) => {
			const { careers, id } = await withCopies();
			await careers.restore(id, "month-2026-02");
			await careers.settled();
			const before = bytes();
			const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
			const failure = Object.assign(new Error("rename failed"), {
				code: "EIO",
			});
			let failed = false;
			await vi.mocked(renameSync).withImplementation(
				(from, to) => {
					if (to === file(id)) failed = true;
					if (failed && (persistent || to === file(id))) throw failure;
					fs.renameSync(from, to);
				},
				async () => {
					await expect(careers.restore(id, copy)).rejects.toBe(failure);
				},
			);
			library().removeLeftovers();
			expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-10");
			expect(bytes()).toEqual(before);
			await careers.restore(id, "safety");
			expect(gameDateOf(file(id))).toBe("2026-03-10");
		},
	);

	/** Restores March with a disk that fails from the final rename on, rollback included. */
	const strandedRestore = async () => {
		const { careers, id } = await withCopies();
		await careers.restore(id, "month-2026-02");
		await careers.settled();
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		let failed = false;
		await vi.mocked(renameSync).withImplementation(
			(from, to) => {
				failed ||= to === file(id);
				if (failed) throw new Error("rename failed");
				fs.renameSync(from, to);
			},
			async () => {
				await expect(careers.restore(id, "month-2026-03")).rejects.toThrow(
					"rename failed",
				);
			},
		);
		return { careers, id };
	};

	it("recovers a failed rollback before the next restore, not after it", async () => {
		const { careers, id } = await strandedRestore();
		await careers.restore(id, "month-2026-03");
		library().removeLeftovers();
		expect(gameDateOf(file(id))).toBe("2026-03-01");
		expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-02-01");
	});

	it.skipIf(process.platform === "win32")(
		"recovers a failed rollback with the copies in a linked folder",
		async () => {
			const { id } = await strandedRestore();
			const elsewhere = join(root(), "elsewhere");
			renameSync(join(folder(), "backups"), elsewhere);
			symlinkSync(elsewhere, join(folder(), "backups"));
			library().removeLeftovers();
			expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-10");
			expect(readdirSync(backups(id)).sort()).toEqual([
				"month-2026-02.sqlite",
				"month-2026-03.sqlite",
				"safety.sqlite",
			]);
		},
	);

	it("lists the copies once the failed rollback is recovered", async () => {
		const { careers, id } = await strandedRestore();
		const safety = (await careers.backups(id)).find(
			({ copy }) => copy === "safety",
		);
		expect(safety?.gameDate).toBe("2026-03-10");
		await careers.restore(id, "safety");
		expect(gameDateOf(file(id))).toBe("2026-03-10");
	});

	it.skipIf(process.platform === "win32")(
		"waits for a linked folder of copies that is not there at the start",
		async () => {
			const { id } = await strandedRestore();
			const elsewhere = join(root(), "elsewhere");
			const unplugged = join(root(), "unplugged");
			renameSync(join(folder(), "backups"), unplugged);
			symlinkSync(elsewhere, join(folder(), "backups"));
			library().removeLeftovers();
			renameSync(unplugged, elsewhere);
			library().removeLeftovers();
			expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-10");
		},
	);

	it.skipIf(process.platform === "win32")(
		"never removes a link with the name of a temporary",
		async () => {
			const { careers, id } = await withCopies();
			const link = join(folder(), `.${id}.sqlite.${"0".repeat(16)}.tmp`);
			symlinkSync(file(id), link);
			await careers.restore(id, "month-2026-02");
			expect(readdirSync(folder())).toContain(basename(link));
		},
	);

	it("rotates only files with the name of a month", async () => {
		const { store, session } = created();
		const mine = copyFile("c1", "month-2026-99");
		mkdirSync(backups("c1"), { recursive: true });
		writeFileSync(mine, "mine");
		utimesSync(mine, new Date(0), new Date(0));
		await playMonths(store, session, "02", "03", "04");
		store.close();
		expect(readdirSync(backups("c1")).sort()).toEqual([
			"month-2026-02.sqlite",
			"month-2026-03.sqlite",
			"month-2026-04.sqlite",
			"month-2026-99.sqlite",
		]);
	});

	it("sweeps the undo file of a restore killed after its final rename", async () => {
		const { id } = await withCopies();
		const before = bytes();
		const undo = join(backups(id), `.${id}.sqlite.${"0".repeat(16)}.undo`);
		copyFileSync(copyFile(id, "month-2026-02"), undo);
		library().removeLeftovers();
		expect(readdirSync(backups(id))).not.toContain(basename(undo));
		expect(bytes()).toEqual(before);
	});

	it("keeps February after restoring January with July to September on disk", async () => {
		const { careers, store, session } = created();
		store.close();
		mkdirSync(backups("c1"), { recursive: true });
		copyFileSync(file("c1"), copyFile("c1", "safety-migrate"));
		const summer = careers.open("c1");
		await playMonths(summer, session, "07", "08", "09");
		summer.close();
		for (const month of ["07", "08", "09"])
			written("c1", `month-2026-${month}`, `2025-${month}-01T00:00:00Z`);

		await careers.restore("c1", "safety-migrate");
		const winter = careers.open("c1");
		play(winter, session, "2026-02-01");
		await winter.backedUp();
		winter.close();
		expect(readdirSync(backups("c1")).sort()).toEqual([
			"month-2026-02.sqlite",
			"month-2026-08.sqlite",
			"month-2026-09.sqlite",
			"safety-migrate.sqlite",
			"safety.sqlite",
		]);
		expect(gameDateOf(copyFile("c1", "month-2026-02"))).toBe("2026-02-01");
	});

	it("restores a copy of an earlier schema, which opening migrates", async () => {
		const { careers } = await withCopies();
		const frozen = join(import.meta.dirname, "fixtures", "schema-v1.sql");
		const old = new DatabaseSync(copyFile("c1", "month-2026-01"));
		old.exec(readFileSync(frozen, "utf8"));
		old.close();
		const facts = storedFacts(copyFile("c1", "month-2026-01"));

		await careers.restore("c1", "month-2026-01");
		careers.open("c1").close();

		const version = peek(file("c1"), (db) =>
			db.prepare("SELECT schema_version FROM meta").get(),
		);
		expect(version).toEqual({ schema_version: SCHEMA_VERSION });
		expect(storedFacts(file("c1"))).toEqual(facts);
	});

	it("keeps the copy before the restore when opening the restored copy migrates it", async () => {
		const { careers } = await withCopies();
		const frozen = join(import.meta.dirname, "fixtures", "schema-v1.sql");
		const old = new DatabaseSync(copyFile("c1", "month-2026-01"));
		old.exec(readFileSync(frozen, "utf8"));
		old.close();
		const before = storedFacts(file("c1"));

		await careers.restore("c1", "month-2026-01");
		careers.open("c1").close();

		// The restore can still be undone: the migration's copy has its own name.
		expect(storedFacts(copyFile("c1", "safety"))).toEqual(before);
		expect(gameDateOf(copyFile("c1", "safety"))).toBe("2026-03-10");
		expect(
			peek(copyFile("c1", "safety-migrate"), (db) =>
				db.prepare("SELECT schema_version FROM meta").get(),
			),
		).toEqual({ schema_version: 1 });
		expect((await careers.backups("c1")).map(({ copy }) => copy)).toEqual(
			expect.arrayContaining(["safety", "safety-migrate"]),
		);
		await careers.restore("c1", "safety");
		expect(storedFacts(file("c1"))).toEqual(before);
	});

	it("waits for a monthly copy that is still being written", async () => {
		const { careers, store, session } = created();
		play(store, session, "2026-02-01");
		await started();
		store.close();
		await careers.restore("c1", "month-2026-02");
		await careers.settled();
		expect(gameDateOf(file("c1"))).toBe("2026-02-01");
		expect(readdirSync(backups("c1")).sort()).toEqual([
			"month-2026-02.sqlite",
			"safety.sqlite",
		]);
	});

	it("replaces a damaged career, which it cannot keep as a safety copy", async () => {
		const { careers } = await withCopies();
		writeFileSync(file("c1"), "not a career any more");
		await careers.restore("c1", "month-2026-03");
		expect(gameDateOf(file("c1"))).toBe("2026-03-01");
		expect(existsSync(copyFile("c1", "safety"))).toBe(false);
		careers.open("c1").close();
	});

	it.each([
		["the caller checked them", (store: CareerStore) => store.load(), [2026]],
		["none if it only read them", undefined, []],
	])(
		"vouches for the closed seasons of the copy: %s (#1978)",
		async (_case, accept, checked) => {
			const { careers, store, session } = created();
			let next = session;
			for (const [day, closedSeason] of [undefined, 2026].entries())
				({ session: next } = persistCommand(
					store,
					toy.handle,
					next,
					add(next, 1),
					(state) => ({
						state: JSON.stringify(state),
						gameDate: `2026-02-0${day + 1}`,
						closedSeason,
						series: [{ id: "day-1", record: "garbage" }],
					}),
				));
			store.close();
			rmSync(backups("c1"), { recursive: true, force: true });
			mkdirSync(backups("c1"), { recursive: true });
			copyFileSync(file("c1"), copyFile("c1", "month-2026-02"));
			await careers.restore("c1", "month-2026-02", accept);
			const restored = openCareer(file("c1"));
			const { checkedSeasons } = restored.load();
			restored.close();
			expect([...checkedSeasons]).toEqual(checked);
		},
	);

	it("drops the journals the replaced career left", async () => {
		const { careers } = await withCopies();
		for (const journal of ["-wal", "-shm", "-journal"])
			writeFileSync(`${file("c1")}${journal}`, "stale");
		await careers.restore("c1", "month-2026-02");
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
		careers.open("c1").close();
	});

	it("does not restore an open career", async () => {
		const { careers } = await withCopies();
		const store = careers.open("c1");
		const before = storedFacts(file("c1"));
		expect(await codeOf(() => careers.restore("c1", "month-2026-02"))).toBe(
			"career-busy",
		);
		expect(storedFacts(file("c1"))).toEqual(before);
		store.close();
	});

	it.each([
		["a copy it does not have", "month-2026-07"],
		["a name that is not a copy", "notes"],
		["a parent folder", "../c2"],
		["a path", "month-2026-02/../../c2"],
		["the career's own file", "../../c1"],
		["an empty name", ""],
	])("refuses %s and changes nothing", async (_case, copy) => {
		const { careers } = await withCopies();
		created(careers, { id: "c2" }).store.close();
		const before = bytes();
		expect(await codeOf(() => careers.restore("c1", copy))).toBe(
			"unknown-backup",
		);
		expect(bytes()).toEqual(before);
	});

	it("refuses a copy of newer rules, which could not be opened (#1835)", async () => {
		const { careers } = await withCopies();
		unpackInPlace(copyFile("c1", "month-2026-03"));
		const copy = new DatabaseSync(copyFile("c1", "month-2026-03"));
		copy.prepare("UPDATE meta SET sim_version = ?").run(SIM_VERSION + 1);
		copy.close();
		const before = bytes();
		expect(await codeOf(() => careers.restore("c1", "month-2026-03"))).toBe(
			"career-too-new",
		);
		expect(bytes()).toEqual(before);
	});

	it("refuses a copy that fails its check and keeps the career", async () => {
		const { careers } = await withCopies();
		unpackInPlace(copyFile("c1", "month-2026-02"));
		truncateSync(copyFile("c1", "month-2026-02"), 8192);
		const before = storedFacts(file("c1"));
		expect(await codeOf(() => careers.restore("c1", "month-2026-02"))).toBe(
			"unknown-backup",
		);
		expect(storedFacts(file("c1"))).toEqual(before);
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
	});

	it("keeps the career when its safety copy cannot be written", async () => {
		const { careers } = await withCopies();
		// A folder in the safety copy's place: its rename fails (#973 names
		// the temporary at random, so the copy itself is what is blocked).
		mkdirSync(join(backups("c1"), "safety.sqlite", "x"), {
			recursive: true,
		});
		const before = storedFacts(file("c1"));
		await expect(careers.restore("c1", "month-2026-02")).rejects.toThrow();
		expect(storedFacts(file("c1"))).toEqual(before);
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
	});
});

describe("how a restore finds the career (#1948)", () => {
	it.each([
		["a sound career", () => {}, "ok"],
		[
			"a career of an earlier schema",
			(path: string) => asFrozen(path, { ironman: false }),
			"ok",
		],
		[
			"a career with a tab in its name",
			(path: string) => {
				const db = new DatabaseSync(path);
				db.exec("UPDATE meta SET name = 'Mi' || char(9) || 'carrera'");
				db.close();
			},
			"ok",
		],
		["a fact gap", withGap, "damaged"],
		[
			"a file that is not a career",
			(path: string) => writeFileSync(path, "not a career any more"),
			"damaged",
		],
	])("reads %s as the restore does", async (_case, change, health) => {
		const { careers, id } = await withCopies();
		change(file(id));
		const before = bytes();
		expect(careers.check(id)).toBe(health);
		expect(bytes()).toEqual(before);
		await careers.restore(id, "month-2026-02");
		expect(existsSync(copyFile(id, "safety"))).toBe(health === "ok");
	});

	// Restoring the safety copy compares the whole file, which opening does
	// not: a copy it would refuse is no way back.
	const REFUSED_COPIES = [
		[
			"a malformed fact of long ago",
			"UPDATE facts SET fact = '{' WHERE position = 0",
		],
		[
			"a fact of long ago under another position",
			"UPDATE facts SET fact = json_set(fact, '$.position', 7) WHERE position = 0",
		],
		["an index this build does not make", "CREATE INDEX extra ON facts (type)"],
		[
			"a version longer than a restore takes",
			`UPDATE meta SET game_version = '${"1".repeat(65)}'`,
		],
	] as const;
	const run = (path: string, sql: string) => {
		const db = new DatabaseSync(path);
		db.exec(sql);
		db.close();
	};
	/** A career with a sound safety copy at the game date 1 March. */
	const withSafety = async () => {
		const found = await withCopies();
		copyFileSync(
			copyFile(found.id, "month-2026-03"),
			copyFile(found.id, "safety"),
		);
		return found;
	};

	it.each(REFUSED_COPIES)(
		"does not keep, nor list as damaged, a career that opens with %s",
		async (_case, sql) => {
			const { careers, id } = await withSafety();
			run(file(id), sql);
			expect(careers.check(id)).toBe("damaged");
			expect(careers.list()[0]?.status).toBe("ok");
			careers.open(id, (store) => store.load()).close();

			await careers.restore(id, "month-2026-02");
			expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-01");
			await careers.restore(id, "safety");
			expect(gameDateOf(file(id))).toBe("2026-03-01");
		},
	);

	it("does not keep a career of an earlier schema that only opens", async () => {
		const { careers, id } = await withSafety();
		asFrozen(file(id), { ironman: false });
		run(file(id), "CREATE INDEX extra ON facts (type)");
		expect(careers.check(id)).toBe("damaged");
		expect(careers.list()[0]?.status).toBe("upgrade");
		await careers.restore(id, "month-2026-02");
		expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-01");
	});

	it.each(REFUSED_COPIES)(
		"restores nothing over an ironman career that opens with %s (#1549)",
		async (_case, sql) => {
			const { careers, id } = await withCopies({ ironman: true });
			run(file(id), sql);
			const before = bytes();
			expect(await codeOf(() => careers.check(id))).toBe("ironman");
			expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
				"ironman",
			);
			expect(bytes()).toEqual(before);
		},
	);

	it.each([
		...REFUSED_COPIES,
		["a fact gap", "DELETE FROM facts WHERE position = 0"] as const,
		["no state row", "DELETE FROM state"] as const,
	])(
		"does not keep a career of newer rules with %s over a sound safety copy",
		async (_case, sql) => {
			const { careers, id } = await withSafety();
			run(file(id), `UPDATE meta SET sim_version = ${SIM_VERSION + 1}; ${sql}`);
			expect(careers.check(id)).toBe("damaged");
			expect(careers.list()[0]?.status).toBe("ok");
			await careers.restore(id, "month-2026-02");
			expect(gameDateOf(copyFile(id, "safety"))).toBe("2026-03-01");
		},
	);

	// #1837: those rows are read when they are asked for, after the load.
	it("reads the rows of closed seasons too, to tell a damaged one", async () => {
		const { careers, id } = await withCopies();
		run(
			file(id),
			`DROP TABLE series; CREATE TABLE series (id TEXT PRIMARY KEY, record);
			INSERT INTO series VALUES ('2025:day-1', x'00')`,
		);
		expect(careers.check(id)).toBe("damaged");
		expect(careers.list()[0]?.status).toBe("damaged");
	});

	// In a real file the schema refuses such a row first. Only the read of the
	// rows as text is broken here: `load` already digests them as bytes.
	it("reads the closed seasons of a career of newer rules too", async () => {
		const { careers, id } = await withCopies();
		run(
			file(id),
			`UPDATE meta SET sim_version = ${SIM_VERSION + 1};
			INSERT INTO series VALUES ('2025:day-1', '{}')`,
		);
		expect(careers.check(id)).toBe("too-new");
		const { iterate } = StatementSync.prototype;
		const spy = vi
			.spyOn(StatementSync.prototype, "iterate")
			.mockImplementation(function* (
				this: StatementSync,
				...args: Parameters<typeof iterate>
			) {
				for (const row of iterate.apply(this, args))
					yield row.id === "2025:day-1" && typeof row.record === "string"
						? { ...row, record: null }
						: row;
				return undefined;
			});
		try {
			expect(careers.check(id)).toBe("damaged");
		} finally {
			spy.mockRestore();
		}
	});

	it("scans the career's file once", async () => {
		const { careers, id } = await withCopies();
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		try {
			careers.check(id);
			const scans = prepare.mock.calls.filter(([sql]) =>
				sql.includes("quick_check"),
			);
			expect(scans).toHaveLength(1);
		} finally {
			prepare.mockRestore();
		}
	});

	it.each([
		["the current schema", () => {}],
		["an earlier schema", (path: string) => asFrozen(path, { ironman: false })],
	])(
		"says the disk failed the read of a career of %s, not a save",
		async (_case, change) => {
			const { careers, id } = await withCopies();
			change(file(id));
			const fail = () => {
				throw Object.assign(new Error("i/o"), { code: "EIO" });
			};
			expect(() => careers.check(id, fail)).toThrow(
				expect.objectContaining({
					code: "career-unreadable",
					params: { reason: "disk-error" },
				}),
			);
			expect(careers.list()[0]?.status).not.toBe("damaged");
		},
	);

	it("knows no career without a file", async () => {
		expect(await codeOf(() => library().check("c1"))).toBe("unknown-career");
	});
});

describe("ironman (B5)", () => {
	it("remembers a fact gap found on open but rechecks a repaired file", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		const before = readFileSync(file(id));
		withGap(file(id));
		expect(await codeOf(() => careers.open(id, (store) => store.load()))).toBe(
			"career-damaged",
		);
		expect(careers.list()[0]?.status).toBe("damaged");
		writeFileSync(file(id), before);
		expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
			"ironman",
		);
		expect(careers.list()[0]?.status).toBe("ok");
	});

	it("forgets that a career was damaged once its file is replaced", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		const healthy = join(root(), "healthy.sqlite");
		copyFileSync(file(id), healthy);
		withGap(file(id));
		expect(await codeOf(() => careers.open(id, (store) => store.load()))).toBe(
			"career-damaged",
		);
		renameSync(healthy, file(id));
		expect(careers.list()[0]?.status).toBe("ok");
	});

	it("detects a fact gap before any attempt to open the career", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		withGap(file(id));
		expect((await careers.backups(id)).map(({ copy }) => copy)).toEqual([
			"month-2026-03",
		]);
		expect(careers.list()[0]?.status).toBe("damaged");
		await careers.restore(id, "month-2026-03");
		expect(existsSync(copyFile(id, "safety"))).toBe(false);
	});

	it("neither lists nor restores the copies of an ironman career", async () => {
		const { careers } = await withCopies({ ironman: true });
		const before = bytes();
		expect(await codeOf(() => careers.backups("c1"))).toBe("ironman");
		expect(await codeOf(() => careers.restore("c1", "month-2026-02"))).toBe(
			"ironman",
		);
		expect(bytes()).toEqual(before);
	});

	it("restores only the last copy of a damaged ironman career", async () => {
		const { careers } = await withCopies({ ironman: true });
		writeFileSync(file("c1"), "not a career any more");
		expect(await careers.backups("c1")).toEqual([
			{
				copy: "month-2026-03",
				gameDate: "2026-03-01",
				savedAt: "2026-11-21T10:00:00.000Z",
			},
		]);
		expect(await codeOf(() => careers.restore("c1", "month-2026-02"))).toBe(
			"ironman",
		);
		await careers.restore("c1", "month-2026-03");
		expect(gameDateOf(file("c1"))).toBe("2026-03-01");
	});

	it("checks the career and the copy once each to restore it (#1978)", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		withGap(file(id));
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		try {
			await careers.restore(id, "month-2026-03");
			const scans = prepare.mock.calls.filter(([sql]) =>
				sql.includes("quick_check"),
			);
			expect(scans).toHaveLength(2);
		} finally {
			prepare.mockRestore();
		}
	});

	it("skips a damaged copy, and restores none of the older ones but the last valid", async () => {
		const { careers, store, session } = created(library(), { ironman: true });
		await playMonths(store, session, "02", "03", "04");
		store.close();
		withGap(file("c1"));
		unpackInPlace(copyFile("c1", "month-2026-04"));
		withGap(copyFile("c1", "month-2026-04"));
		const before = bytes();
		expect(await codeOf(() => careers.restore("c1", "month-2026-02"))).toBe(
			"ironman",
		);
		expect(await codeOf(() => careers.restore("c1", "month-2026-04"))).toBe(
			"unknown-backup",
		);
		expect(bytes()).toEqual(before);
		await careers.restore("c1", "month-2026-03");
		expect(gameDateOf(file("c1"))).toBe("2026-03-01");
	});

	it("never offers an older copy when the disk fails to read the last one", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		writeFileSync(file(id), "not a career any more");
		unpackInPlace(copyFile(id, "month-2026-03"));
		const before = bytes();
		const failure = Object.assign(new Error("disk I/O error"), {
			code: "ERR_SQLITE_ERROR",
			errcode: 10,
		});
		const prepare = DatabaseSync.prototype.prepare;
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(function (this: DatabaseSync, sql: string) {
				if (this.location()?.endsWith("month-2026-03.sqlite")) throw failure;
				return prepare.call(this, sql);
			});
		try {
			await expect(careers.backups(id)).rejects.toThrow(failure);
			await expect(careers.restore(id, "month-2026-02")).rejects.toBe(failure);
		} finally {
			spy.mockRestore();
		}
		expect(bytes()).toEqual(before);
	});

	it("counts as damaged an ironman career whose file fails its check", async () => {
		const { careers } = await withCopies({ ironman: true });
		// The meta page survives; the rest of the file does not.
		truncateSync(file("c1"), 8192);
		expect((await careers.backups("c1")).map(({ copy }) => copy)).toEqual([
			"month-2026-03",
		]);
	});

	it("offers nothing for a damaged ironman career with no copies", async () => {
		const { careers, store } = created(library(), { ironman: true });
		store.close();
		writeFileSync(file("c1"), "not a career any more");
		expect(await careers.backups("c1")).toEqual([]);
	});
});

describe("a career another program holds is busy, not damaged (#1549)", () => {
	it("refuses as busy the copies of an ironman career it cannot read for a lock", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		const before = readFileSync(file(id));
		const release = lockCareer(id);
		try {
			expect(await codeOf(() => careers.backups(id))).toBe("career-busy");
			expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
				"career-busy",
			);
			expect(await codeOf(() => careers.open(id))).toBe("career-busy");
		} finally {
			release();
		}
		expect(readFileSync(file(id)).equals(before)).toBe(true);
		expect(existsSync(copyFile(id, "safety"))).toBe(false);
		expect(careers.list()[0]?.status).toBe("ok");
		expect(await codeOf(() => careers.backups(id))).toBe("ironman");
	});

	it("never replaces a career that is not ironman while another program holds it", async () => {
		const { careers, id } = await withCopies();
		const before = readFileSync(file(id));
		const release = lockCareer(id);
		try {
			expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
				"career-busy",
			);
		} finally {
			release();
		}
		expect(readFileSync(file(id)).equals(before)).toBe(true);
		expect(careers.list()[0]?.status).toBe("ok");
	});

	it.each([
		["checks", 1],
		["migrates", 2],
	])(
		"keeps an earlier schema's career when the temporary it %s is locked",
		async (_step, locked) => {
			const { careers, id } = await withCopies();
			asFrozen(file(id), { ironman: false });
			const before = bytes();
			const prepare = DatabaseSync.prototype.prepare;
			// The temporaries of the career to keep: its copy and the one migrated.
			const temporaries = new Set<string>();
			const spy = vi
				.spyOn(DatabaseSync.prototype, "prepare")
				.mockImplementation(function (this: DatabaseSync, sql: string) {
					const path = this.location();
					if (path?.endsWith(".tmp")) {
						temporaries.add(path);
						if (temporaries.size === locked) throw lockError();
					}
					return prepare.call(this, sql);
				});
			try {
				expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
					"career-busy",
				);
			} finally {
				spy.mockRestore();
			}
			expect(bytes()).toEqual(before);
		},
	);

	it("refuses as busy a career locked while it becomes the safety copy", async () => {
		const { careers, id } = await withCopies();
		await careers.restore(id, "month-2026-02");
		await careers.settled();
		const before = bytes();
		const prepare = DatabaseSync.prototype.prepare;
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(function (this: DatabaseSync, sql: string) {
				if (sql.startsWith("VACUUM INTO")) throw lockError();
				return prepare.call(this, sql);
			});
		try {
			expect(await codeOf(() => careers.restore(id, "month-2026-03"))).toBe(
				"career-busy",
			);
		} finally {
			spy.mockRestore();
		}
		expect(bytes()).toEqual(before);
	});

	it("refuses as busy a career locked while it is read", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		const locked = () => {
			throw lockError();
		};
		expect(await codeOf(() => careers.backups(id, locked))).toBe("career-busy");
		expect(
			await codeOf(() => careers.restore(id, "month-2026-03", locked)),
		).toBe("career-busy");
		expect(existsSync(copyFile(id, "safety"))).toBe(false);
		expect(careers.list()[0]?.status).toBe("ok");
	});
});

describe("only damage lets an ironman career restore (#1549)", () => {
	const bug = new TypeError("a bug in the reader");
	const broken = () => {
		throw bug;
	};

	it("passes on a failure of the reader, which is not damage", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		await expect(careers.backups(id, broken)).rejects.toThrow(bug);
		await expect(careers.restore(id, "month-2026-03", broken)).rejects.toBe(
			bug,
		);
		expect(existsSync(copyFile(id, "safety"))).toBe(false);
		expect(careers.list()[0]?.status).toBe("ok");
	});

	it("passes on a failure of the reader of an earlier schema", async () => {
		const { careers, id } = await withCopies({ ironman: true });
		asFrozen(file(id), { ironman: true });
		expect(await codeOf(() => careers.backups(id))).toBe("ironman");
		await expect(careers.backups(id, broken)).rejects.toThrow(bug);
		expect(careers.list()[0]?.status).toBe("upgrade");
	});

	it("lists the copies of a career that is not ironman without reading it", async () => {
		const { careers, id } = await withCopies();
		const accept = vi.fn();
		expect((await careers.backups(id, accept)).map(({ copy }) => copy)).toEqual(
			["month-2026-03", "month-2026-02"],
		);
		expect(accept).not.toHaveBeenCalled();
	});
});
