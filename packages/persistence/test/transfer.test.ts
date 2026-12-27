import { randomBytes } from "node:crypto";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	symlinkSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import {
	careerSessionCommands,
	PLAYER_ATTRIBUTES,
} from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import {
	type CareerLibrary,
	careerLibrary,
	persistCommand,
	SCHEMA_VERSION,
} from "../index";
import { checkImport, IMPORT_CHUNK, stageImport } from "../transfer";
import { add, firstCareer, label, peek, snapshot, tempDir, toy } from "./toy";

const disk = vi.hoisted(() => ({
	writeLimit: Infinity,
	/** Reads of a file by chunks that work before the disk fails. */
	reads: Infinity,
	/** Writes by chunks that work before the disk fails. */
	writes: Infinity,
	/** Set by a test: told the bytes each read adds and each write takes. */
	moved: undefined as ((bytes: number) => void) | undefined,
	/** The call that fails on the file of an import, and with what. */
	failing: undefined as { call: string; path: string } | undefined,
}));
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	const on =
		<A extends unknown[], R>(call: string, run: (...args: A) => R) =>
		(...args: A): R => {
			if (disk.failing?.call === call && disk.failing.path === args[0])
				throw Object.assign(new Error("disk"), { code: "EIO" });
			return run(...args);
		};
	return {
		...fs,
		statSync: on("statSync", fs.statSync as (...args: unknown[]) => unknown),
		openSync: on("openSync", fs.openSync),
		writeSync: (fd: number, bytes: Buffer, offset: number, length: number) => {
			if (disk.writes-- <= 0)
				throw Object.assign(new Error("disk"), { code: "EIO" });
			const limited = Math.min(length, disk.writeLimit);
			const written = fs.writeSync(fd, bytes, offset, limited);
			disk.moved?.(-written);
			return written;
		},
		readSync: (...args: Parameters<typeof fs.readSync>) => {
			if (disk.reads-- <= 0)
				throw Object.assign(new Error("disk"), { code: "EIO" });
			const read = fs.readSync(...args);
			disk.moved?.(read);
			return read;
		},
	};
});

/**
 * Set by a test: the snapshot's worker flags it (slot 0 to 1) right before it
 * reads the career, the read that waits for a lock (#1406).
 */
const reading = vi.hoisted(() => ({
	flag: undefined as Int32Array | undefined,
}));

vi.mock("node:worker_threads", async (importOriginal) => {
	const threads = await importOriginal<typeof import("node:worker_threads")>();
	const READ = 'const { page_count } = db.prepare("PRAGMA page_count").get();';
	function Worker(
		script: string,
		options: NonNullable<ConstructorParameters<typeof threads.Worker>[1]>,
	) {
		const flag = reading.flag;
		if (!flag) return new threads.Worker(script, options);
		if (!script.includes(READ)) throw new Error("The snapshot reads no more");
		const flagged = script.replace(
			READ,
			`const flag = new Int32Array(workerData.reading);
			Atomics.store(flag, 0, 1);
			${READ}`,
		);
		return new threads.Worker(flagged, {
			...options,
			workerData: { ...options.workerData, reading: flag.buffer },
		});
	}
	return { ...threads, Worker };
});

// Plan 28, #810: «Exportar» writes a consistent copy of a career where main's
// dialog says, and «Importar» takes a file the user chose, which nothing
// trusts: it is copied under a name made from a new id, checked, migrated if
// older and only then becomes a career of the folder.

const root = tempDir();
const folder = () => join(root(), "careers");
/** Where the user keeps files, outside the careers folder. */
const outside = () => {
	const dir = join(root(), "fuera");
	mkdirSync(dir, { recursive: true });
	return dir;
};

const clock = () => {
	let minute = 0;
	return () => new Date(Date.UTC(2026, 11, 1, 10, minute++));
};

const library = (now = clock()) => careerLibrary(folder(), now);

const newCareer = (overrides: Partial<typeof label> = {}) => {
	const { career } = firstCareer();
	return { ...career, label: { ...label, ...overrides } };
};

const file = (id: string) => join(folder(), `${id}.sqlite`);

/** A career `c1` with three commands, closed, and its library. */
const saved = (overrides: Partial<typeof label> = {}) => {
	const careers = library();
	const store = careers.create("c1", newCareer(overrides));
	let { session } = firstCareer();
	for (const n of [2, 3]) {
		({ session } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, n),
			snapshot,
		));
	}
	store.close();
	return careers;
};

/** Everything a career holds but its `meta`, which says who and when. */
const contents = (path: string) =>
	peek(path, (db) =>
		Object.fromEntries(
			["content", "facts", "state", "series"].map((table) => [
				table,
				db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
			]),
		),
	);

/** The projection tables of a career (#731), with their rows. */
const projections = (path: string) =>
	peek(path, (db) =>
		Object.fromEntries(
			[
				"meta",
				"honours",
				"players",
				"teams",
				"head_to_head",
				"trajectory",
				"managers",
				"moves",
				"placings",
				"rosters",
				"ranking_series",
				"ranking_weeks",
			].map((name) => [
				name,
				db.prepare(`SELECT * FROM projections_${name} ORDER BY 1, 2`).all(),
			]),
		),
	);

const metaOf = (path: string) =>
	peek(path, (db) => db.prepare("SELECT * FROM meta").get()) as Record<
		string,
		unknown
	>;

const codeOf = async (run: () => unknown) => {
	try {
		await run();
	} catch (error) {
		return (error as { code?: unknown }).code;
	}
	throw new Error("It did not throw");
};

/** Locks `c1` as a program holding it would, readers too; returns the release. */
const lockCareer = () => {
	const holder = new DatabaseSync(file("c1"));
	holder.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
	return () => {
		if (!holder.isOpen) return;
		holder.exec("COMMIT");
		holder.close();
	};
};

/** Exports `c1` of `careers` to a file outside the careers folder. */
const exported = async (careers: CareerLibrary, name = "c1.rlcareer") => {
	const to = join(outside(), name);
	await careers.export("c1", to);
	return to;
};

/** The SQLite inside an exported file, written next to it as `<file>.sqlite`. */
const unpacked = (path: string) => {
	const plain = `${path}.sqlite`;
	writeFileSync(plain, gunzipSync(readFileSync(path)));
	return plain;
};

/** An export in the previous format (#810): the SQLite as is, not compressed. */
const legacy = async (careers: CareerLibrary, name = "legacy.rlcareer") => {
	const to = await exported(careers, name);
	writeFileSync(to, gunzipSync(readFileSync(to)));
	return to;
};

/** A copy of an exported career that `change` alters, as an attacker would. */
const forged = async (change: (db: DatabaseSync) => void) => {
	const from = await legacy(saved(), "forged.rlcareer");
	const db = new DatabaseSync(from);
	try {
		change(db);
	} finally {
		db.close();
	}
	return from;
};

const notPosixRoot = process.platform === "win32" || process.getuid?.() === 0;

describe("exporting a career (X1)", () => {
	it("refuses an oversized export without replacing the destination", async () => {
		const careers = saved();
		const to = await exported(careers);
		const maxBytes = gunzipSync(readFileSync(to)).length;
		const original = Buffer.from("keep");
		writeFileSync(to, original);
		await expect(
			careers.export("c1", to, { maxBytes: maxBytes - 1 }),
		).rejects.toMatchObject({
			code: "export-failed",
			params: { reason: "too-large" },
		});
		expect(readFileSync(to)).toEqual(original);
		await careers.export("c1", to, { maxBytes });
		await careers.import("n1", to, { maxBytes });
		expect(contents(file("n1"))).toEqual(contents(file("c1")));
	});

	it("writes the career as one gzip file holding a SQLite with the same contents", async () => {
		const careers = saved();
		const to = await exported(careers);
		const bytes = readFileSync(to);
		expect([...bytes.subarray(0, 2)]).toEqual([0x1f, 0x8b]);
		expect(gunzipSync(bytes).subarray(0, 16).toString()).toBe(
			"SQLite format 3\0",
		);
		const plain = unpacked(to);
		expect(contents(plain)).toEqual(contents(file("c1")));
		expect(metaOf(plain)).toEqual(metaOf(file("c1")));
		// A standalone file: opening it does not need a `-wal` next to it.
		expect(
			peek(plain, (db) => db.prepare("PRAGMA journal_mode").get()),
		).toEqual({ journal_mode: "delete" });
		expect(readdirSync(outside()).sort()).toEqual([
			"c1.rlcareer",
			"c1.rlcareer.sqlite",
		]);
	});

	it("leaves out the projections, which opening the career rebuilds (#981)", async () => {
		const careers = saved();
		const plain = unpacked(await exported(careers));
		const tables = peek(plain, (db) =>
			db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all(),
		).map(({ name }) => String(name));
		expect(tables.filter((name) => name.startsWith("projections_"))).toEqual(
			[],
		);
		expect(tables).toEqual(expect.arrayContaining(["meta", "facts", "state"]));
		// The career itself keeps its projections.
		expect(Object.keys(projections(file("c1")))).toHaveLength(12);
	});

	it("is smaller than the career's SQLite", async () => {
		const careers = saved();
		const to = await exported(careers);
		expect(statSync(to).size).toBeLessThan(statSync(file("c1")).size);
	});

	it("copies what an open career has only in its write-ahead log", async () => {
		const careers = library();
		const store = careers.create("c1", newCareer());
		const { session } = firstCareer();
		persistCommand(store, toy.handle, session, add(session, 5), snapshot);
		const to = join(outside(), "open.rlcareer");
		await careers.export("c1", to);
		expect(contents(unpacked(to))).toEqual(contents(file("c1")));
		expect(store.load().position).toBe(4);
		store.close();
	});

	it("waits for a lock another connection holds on the career (#1406)", async () => {
		saved();
		// The test releases the lock: its wait never runs out by the clock.
		const careers = careerLibrary(folder(), clock(), undefined, 2 ** 31 - 1);
		const release = lockCareer();
		const to = join(outside(), "locked.rlcareer");
		const flag = new Int32Array(new SharedArrayBuffer(4));
		reading.flag = flag;
		try {
			// The lock is not damage: the export goes on and waits for it.
			let settled = false;
			const exporting = careers.export("c1", to).finally(() => {
				settled = true;
			});
			// The worker reads while the lock is held, so its read must wait.
			await expect
				.poll(() => Atomics.load(flag, 0), { timeout: 10_000 })
				.toBe(1);
			await new Promise(setImmediate);
			expect(settled).toBe(false);
			release();
			await exporting;
		} finally {
			release();
			reading.flag = undefined;
		}
		expect(contents(unpacked(to))).toEqual(contents(file("c1")));
	});

	it("fails as a folder it cannot write when the lock outlasts its wait (#1406)", async () => {
		saved();
		const careers = careerLibrary(folder(), clock(), undefined, 20);
		const release = lockCareer();
		try {
			await expect(
				careers.export("c1", join(outside(), "locked.rlcareer")),
			).rejects.toMatchObject({
				code: "export-failed",
				params: { reason: "read-only" },
			});
			expect(readdirSync(outside())).toEqual([]);
		} finally {
			release();
		}
	});

	it("tells a career the disk cannot read from a damaged one (#1866)", async () => {
		const careers = saved();
		const before = readFileSync(file("c1"));
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(() => {
				throw Object.assign(new Error("disk I/O error"), {
					code: "ERR_SQLITE_ERROR",
					errcode: 10,
				});
			});
		try {
			await expect(
				careers.export("c1", join(outside(), "c1.rlcareer")),
			).rejects.toMatchObject({
				code: "career-unreadable",
				params: { reason: "disk-error" },
			});
		} finally {
			spy.mockRestore();
		}
		expect(readdirSync(outside())).toEqual([]);
		expect(readFileSync(file("c1")).equals(before)).toBe(true);
	});

	it("leaves no journal next to a closed career (#1406)", async () => {
		await exported(saved());
		expect(readdirSync(folder())).toEqual(["c1.sqlite"]);
	});

	it("replaces a file the user chose to write over", async () => {
		const to = join(outside(), "c1.rlcareer");
		writeFileSync(to, "an older file");
		await saved().export("c1", to);
		expect(contents(unpacked(to))).toEqual(contents(file("c1")));
	});

	it("never touches a file of the user named like a temporary copy (#964)", async () => {
		const careers = saved();
		const user = ["c1.rlcareer.part", "c1.rlcareer.part-journal"];
		for (const name of user) writeFileSync(join(outside(), name), name);
		const to = await exported(careers);
		expect(contents(unpacked(to))).toEqual(contents(file("c1")));
		// A failed export: a folder where the file goes cannot be replaced.
		const folderThere = join(outside(), "dir.rlcareer");
		mkdirSync(folderThere);
		await expect(careers.export("c1", folderThere)).rejects.toThrow();
		for (const name of user)
			expect(readFileSync(join(outside(), name), "utf8")).toBe(name);
		expect(readdirSync(folderThere)).toEqual([]);
		expect(readdirSync(outside()).sort()).toEqual(
			["c1.rlcareer", "c1.rlcareer.sqlite", "dir.rlcareer", ...user].sort(),
		);
	});

	it("does not know a career with no file, nor an id that is not one", async () => {
		const careers = saved();
		const to = join(outside(), "x.rlcareer");
		expect(await codeOf(() => careers.export("missing", to))).toBe(
			"unknown-career",
		);
		expect(await codeOf(() => careers.export("../c1", to))).toBe(
			"unknown-career",
		);
		expect(existsSync(to)).toBe(false);
	});

	it("refuses a damaged career", async () => {
		const careers = saved();
		writeFileSync(file("text"), "not a database");
		const to = join(outside(), "x.rlcareer");
		expect(await codeOf(() => careers.export("text", to))).toBe(
			"career-damaged",
		);
		expect(existsSync(to)).toBe(false);
	});

	it.skipIf(notPosixRoot)(
		"fails in a folder it cannot write and leaves nothing there",
		async () => {
			const careers = saved();
			const locked = join(outside(), "locked");
			mkdirSync(locked);
			chmodSync(locked, 0o555);
			try {
				await expect(
					careers.export("c1", join(locked, "c1.rlcareer")),
				).rejects.toThrow();
				expect(readdirSync(locked)).toEqual([]);
			} finally {
				chmodSync(locked, 0o755);
			}
		},
	);
});

describe("exporting into the careers folder", () => {
	/** The refusal of exporting `c1` to `to`, which must write nothing. */
	let careers: CareerLibrary | undefined;
	const refusal = async (to: string) => {
		careers ??= saved();
		const before = readdirSync(folder(), { recursive: true }).sort();
		let error: unknown;
		try {
			await careers.export("c1", to);
		} catch (thrown) {
			error = thrown;
		}
		expect(readdirSync(folder(), { recursive: true }).sort()).toEqual(before);
		const { code, params } = error as { code?: unknown; params?: unknown };
		return { code, params };
	};
	const refused = {
		code: "export-failed",
		params: { reason: "careers-folder" },
	};

	it("refuses the careers folder and the folders inside it", async () => {
		careers = undefined;
		expect(await refusal(join(folder(), "c1.rlcareer"))).toEqual(refused);
		expect(await refusal(join(folder(), "c2.sqlite"))).toEqual(refused);
		mkdirSync(join(folder(), "backups", "c1"), { recursive: true });
		expect(
			await refusal(join(folder(), "backups", "c1", "x.rlcareer")),
		).toEqual(refused);
		expect(
			await refusal(join(outside(), "..", "careers", "x.rlcareer")),
		).toEqual(refused);
	});

	it.skipIf(process.platform === "win32")(
		"refuses the careers folder through a link to it",
		async () => {
			careers = undefined;
			const link = join(outside(), "link");
			symlinkSync(folder(), link);
			expect(await refusal(join(link, "x.rlcareer"))).toEqual(refused);
		},
	);

	it("exports to a folder whose name only starts like it", async () => {
		const careers = saved();
		const near = `${folder()}-copias`;
		mkdirSync(near);
		await careers.export("c1", join(near, "c1.rlcareer"));
		expect(readdirSync(near)).toEqual(["c1.rlcareer"]);
	});
});

describe("leftovers of an import the app did not finish", () => {
	it("removes the copies of unfinished imports and nothing else", () => {
		const careers = saved();
		const leftovers = [
			"a.sqlite.part",
			"a.sqlite.part-wal",
			"a.sqlite.part-shm",
			"b.sqlite.part-journal",
		];
		const kept = [
			"c1.sqlite",
			"no id!.sqlite.part",
			"x.y.sqlite.part",
			"a.part",
			"notes.txt",
		];
		for (const name of [...leftovers, ...kept])
			if (!existsSync(join(folder(), name)))
				writeFileSync(join(folder(), name), "x");
		mkdirSync(join(folder(), "d.sqlite.part"));
		careers.removeLeftovers();
		expect(readdirSync(folder()).sort()).toEqual(
			[...kept, "d.sqlite.part"].sort(),
		);
	});

	it.skipIf(process.platform === "win32")(
		"removes no link, nor the file it points to",
		() => {
			const careers = saved();
			const target = join(outside(), "keep.sqlite");
			writeFileSync(target, "mine");
			symlinkSync(target, join(folder(), "e.sqlite.part"));
			careers.removeLeftovers();
			expect(readdirSync(folder()).sort()).toEqual([
				"c1.sqlite",
				"e.sqlite.part",
			]);
			expect(readFileSync(target, "utf8")).toBe("mine");
		},
	);

	it("removes the temporaries a killed core left, and only those (#1164)", () => {
		const careers = saved();
		const hex = "0123456789abcdef";
		const backups = join(folder(), "backups", "c1");
		mkdirSync(backups, { recursive: true });
		const leftovers = [
			join(backups, `.month-2026-02.sqlite.${hex}.tmp`),
			join(backups, `.month-2026-02.sqlite.${hex}.tmp-wal`),
			join(backups, `.safety.sqlite.${hex}.tmp`),
			join(backups, `.safety-migrate.sqlite.${hex}.tmp-journal`),
			join(folder(), `.c1.sqlite.${hex}.tmp`),
			join(folder(), `.c1.sqlite.${hex}.tmp-shm`),
			// The plain copy of an export (#1366).
			join(folder(), `.export.${hex}.tmp`),
			join(folder(), `.export.${hex}.tmp-journal`),
		];
		const kept = [
			join(backups, "month-2026-02.sqlite"),
			join(backups, "month-2026-02.sqlite.tmp"),
			join(backups, ".month-2026-02.sqlite.tmp"),
			join(backups, `.notes.sqlite.${hex}.tmp`),
			join(backups, `.month-2026-02.sqlite.${hex}.tmp.bak`),
			join(backups, `month-2026-02.sqlite.${hex}.tmp`),
			join(backups, "mine.tmp"),
			join(folder(), `.no id!.sqlite.${hex}.tmp`),
			join(folder(), `.c1.sqlite.${hex}.txt`),
			join(folder(), ".export.tmp"),
			join(folder(), `export.${hex}.tmp`),
		];
		for (const path of [...leftovers, ...kept]) writeFileSync(path, "x");
		careers.removeLeftovers();
		for (const path of leftovers) expect(existsSync(path)).toBe(false);
		for (const path of kept) expect(existsSync(path)).toBe(true);
	});

	it("does nothing without a careers folder", () => {
		library().removeLeftovers();
		expect(existsSync(folder())).toBe(false);
	});
});

describe("importing a career (X2, X3)", () => {
	it("copies every byte across partial writes", async () => {
		saved();
		const to = join(outside(), "copy.sqlite");
		disk.writeLimit = 4093;
		try {
			expect(await stageImport(file("c1"), to, statSync(file("c1")).size)).toBe(
				true,
			);
		} finally {
			disk.writeLimit = Infinity;
		}
		expect(readFileSync(to).equals(readFileSync(file("c1")))).toBe(true);
	});

	// #1837: the file was read whole and unpacked in memory, up to 1 GB each.
	it.each([
		["a compressed file", gzipSync],
		["a plain file", (bytes: Buffer) => bytes],
	])("holds only a few chunks of %s at a time", async (_case, pack) => {
		// Random bytes do not shrink: what is read and not yet written is held.
		const bytes = randomBytes(24 * IMPORT_CHUNK + 5);
		const from = join(outside(), "long.rlcareer");
		writeFileSync(from, pack(bytes));
		const to = join(outside(), "long.sqlite");
		let [held, most, written] = [0, 0, 0];
		disk.moved = (count) => {
			held += count;
			most = Math.max(most, held);
			if (count < 0) written -= count;
		};
		try {
			expect(await stageImport(from, to, 2 * bytes.length)).toBe(true);
		} finally {
			disk.moved = undefined;
		}
		expect(readFileSync(to).equals(bytes)).toBe(true);
		// Every byte went through the counted writes, none by another way.
		expect(written).toBe(bytes.length);
		expect(most).toBeLessThanOrEqual(5 * IMPORT_CHUNK);
	});

	// The number of a closed file may already be another file's.
	it("reads nothing more of a compressed file once it refuses it", async () => {
		const max = 8 * IMPORT_CHUNK;
		const from = join(outside(), "long.rlcareer");
		writeFileSync(
			from,
			gzipSync(Buffer.concat([Buffer.alloc(max), randomBytes(max / 2)])),
		);
		expect(await stageImport(from, join(outside(), "x"), max)).toBe(false);
		disk.reads = 0;
		// What the streams had under way ends in the next turns of the loop.
		for (let turn = 0; turn < 10; turn++)
			await new Promise((done) => setImmediate(done));
		const { reads } = disk;
		disk.reads = Infinity;
		// Each read, which fails, would take one more.
		expect(reads).toBe(0);
	});

	it.each([
		["a write of the unpacked career", "writes"],
		["a read of the compressed file", "reads"],
	] as const)(
		"leaves nothing when the disk fails halfway through %s",
		async (_case, failing) => {
			const careers = saved();
			const from = join(outside(), "long.rlcareer");
			writeFileSync(from, gzipSync(randomBytes(8 * IMPORT_CHUNK)));
			disk[failing] = 4;
			try {
				await expect(careers.import("n1", from)).rejects.toThrowError(
					expect.objectContaining({ code: "EIO" }),
				);
			} finally {
				disk[failing] = Infinity;
			}
			expect(readdirSync(folder())).toEqual(["c1.sqlite"]);
		},
	);

	it("reports a disk error when a write returns zero bytes", async () => {
		const careers = saved();
		disk.writeLimit = 0;
		try {
			await expect(careers.import("n1", file("c1"))).rejects.toThrowError(
				expect.objectContaining({ code: "EIO" }),
			);
		} finally {
			disk.writeLimit = Infinity;
		}
		expect(existsSync(file("n1"))).toBe(false);
		expect(existsSync(`${file("n1")}.part`)).toBe(false);
	});

	it.each(["statSync", "openSync"])(
		"reports a disk error of %s on the user's file",
		async (call) => {
			const careers = saved();
			const from = await legacy(careers);
			disk.failing = { call, path: from };
			try {
				await expect(careers.import("n1", from)).rejects.toThrowError(
					expect.objectContaining({ code: "EIO" }),
				);
			} finally {
				disk.failing = undefined;
			}
			expect(readdirSync(folder())).toEqual(["c1.sqlite"]);
		},
	);

	it("reports a disk error halfway through reading the user's file", async () => {
		const careers = saved();
		const from = await legacy(careers);
		disk.reads = 1;
		try {
			await expect(careers.import("n1", from)).rejects.toThrowError(
				expect.objectContaining({ code: "EIO" }),
			);
		} finally {
			disk.reads = Infinity;
		}
		expect(readdirSync(folder())).toEqual(["c1.sqlite"]);
	});

	it.each([
		["🚀abc", 55],
		["🇪🇸ab", 54],
		["👩‍🚀ab", 53],
	])(
		"omits an emoji split by a numbered name suffix (%s)",
		async (end, length) => {
			const prefix = "x".repeat(length);
			const careers = saved({ name: `${prefix}${end}` });
			await careers.import("n1", await exported(careers));
			expect(metaOf(file("n1")).name).toBe(`${prefix} (2)`);
		},
	);

	it("copies the file under the new id, checked, and lists it", async () => {
		const careers = saved({ name: "Mi carrera", ironman: true });
		const from = await exported(careers);
		const before = readFileSync(from);

		await careers.import("n1", from);

		expect(readFileSync(from)).toEqual(before);
		expect(contents(file("n1"))).toEqual(contents(file("c1")));
		expect(careers.list()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: "n1",
					status: "ok",
					name: "Mi carrera (2)",
					ironman: true,
					team: "t1",
				}),
			]),
		);
		// Only the career's own file: no copy in progress, no journals.
		expect(readdirSync(folder()).sort()).toEqual(["c1.sqlite", "n1.sqlite"]);
	});

	it("keeps the name when no career has it, and stamps when it came", async () => {
		const careers = saved({ name: "Única" });
		const from = await exported(careers);
		await careers.remove("c1");
		await careers.import("n1", from);
		expect(metaOf(file("n1"))).toEqual(
			expect.objectContaining({
				name: "Única",
				last_opened: "2026-12-01T10:01:00.000Z",
			}),
		);
		expect(careers.list()[0]?.id).toBe("n1");
	});

	it("imports the same file twice as two careers with numbered names", async () => {
		const careers = saved({ name: "Forge" });
		const from = await exported(careers);
		await careers.import("n1", from);
		await careers.import("n2", from);
		expect(
			careers
				.list()
				.map((entry) => ("name" in entry ? entry.name : ""))
				.sort(),
		).toEqual(["Forge", "Forge (2)", "Forge (3)"]);
	});

	it("keeps a numbered name within 60 characters", async () => {
		const name = "x".repeat(60);
		const careers = saved({ name });
		await careers.import("n1", await exported(careers));
		expect(metaOf(file("n1")).name).toBe(`${"x".repeat(56)} (2)`);
	});

	it("names the career's file only by its id, wherever the file came from", async () => {
		const careers = saved();
		const dir = join(outside(), "carpeta rara ñ", "..", "otra carpeta");
		mkdirSync(dir, { recursive: true });
		const from = join(dir, "c1.sqlite");
		await careers.export("c1", from);
		await careers.import("n1", from);
		expect(readdirSync(folder()).sort()).toEqual(["c1.sqlite", "n1.sqlite"]);
	});

	it.skipIf(process.platform === "win32")(
		"follows a link to a career file",
		async () => {
			const careers = saved();
			const from = await exported(careers);
			const link = join(outside(), "link.rlcareer");
			symlinkSync(from, link);
			await careers.import("n1", link);
			expect(contents(file("n1"))).toEqual(contents(file("c1")));
		},
	);

	it("migrates a career of an older schema", async () => {
		const careers = library();
		const v1 = join(outside(), "v1.rlcareer");
		const db = new DatabaseSync(v1);
		db.exec(
			readFileSync(
				join(import.meta.dirname, "fixtures", "schema-v1.sql"),
				"utf8",
			),
		);
		db.close();
		const before = readFileSync(v1);

		await careers.import("n1", v1);

		expect(readFileSync(v1)).toEqual(before);
		expect(metaOf(file("n1")).schema_version).toBe(SCHEMA_VERSION);
		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "n1", status: "ok", name: "" }),
		]);
	});

	it("rewrites the content copy of an older career as opening it does (N22)", async () => {
		const careers = library();
		const v2 = join(outside(), "v2.rlcareer");
		const db = new DatabaseSync(v2);
		db.exec(
			readFileSync(
				join(import.meta.dirname, "fixtures", "schema-v2.sql"),
				"utf8",
			),
		);
		db.close();

		await careers.import("n1", v2);

		const { json } = peek(file("n1"), (copy) =>
			copy.prepare("SELECT json FROM content").get(),
		) as { json: string };
		const { match } = JSON.parse(json) as {
			match: { players: { attributes: object }[] };
		};
		expect(match.players.length).toBeGreaterThan(0);
		for (const { attributes } of match.players)
			expect(Object.keys(attributes)).toEqual([...PLAYER_ATTRIBUTES]);
		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "n1", status: "ok", name: "Forge 2026" }),
		]);
	});

	// The projections are a cache of the facts (#731): an imported file's are
	// never trusted, whatever their rows or their tables' shape.
	it("rebuilds the projections of an imported file from its facts", async () => {
		const careers = saved();
		// A file of the previous format, which still carried its projections.
		const from = join(outside(), "old.rlcareer");
		copyFileSync(file("c1"), from);
		const db = new DatabaseSync(from);
		db.exec(
			"INSERT INTO projections_honours VALUES (2026, 'lec', 'forged', 0, NULL);" +
				"DROP TABLE projections_players;" +
				"CREATE TABLE projections_players (old TEXT);",
		);
		db.close();

		await careers.import("n1", from);

		expect(projections(file("n1"))).toEqual(projections(file("c1")));
	});

	it("imports the compressed export without projections as the same career", async () => {
		const careers = saved();
		await careers.import("n1", await exported(careers));
		expect(contents(file("n1"))).toEqual(contents(file("c1")));
		expect(projections(file("n1"))).toEqual(projections(file("c1")));
		const [imported, original] = [careers.open("n1"), careers.open("c1")];
		expect(imported.load()).toEqual(original.load());
		imported.close();
		original.close();
	});

	it("still imports a file of the previous format, not compressed", async () => {
		const careers = saved();
		const from = await legacy(careers);
		expect(readFileSync(from).subarray(0, 16).toString()).toBe(
			"SQLite format 3\0",
		);
		await careers.import("n1", from);
		expect(contents(file("n1"))).toEqual(contents(file("c1")));
		expect(projections(file("n1"))).toEqual(projections(file("c1")));
		const [imported, original] = [careers.open("n1"), careers.open("c1")];
		expect(imported.load()).toEqual(original.load());
		imported.close();
		original.close();
	});

	it("imports a file of the previous format that has no projection tables", async () => {
		const careers = saved();
		const from = await legacy(careers);
		const db = new DatabaseSync(from);
		for (const name of [
			"meta",
			"honours",
			"players",
			"head_to_head",
			"trajectory",
		])
			db.exec(`DROP TABLE IF EXISTS projections_${name}`);
		db.close();

		await careers.import("n1", from);

		expect(contents(file("n1"))).toEqual(contents(file("c1")));
		expect(projections(file("n1"))).toEqual(projections(file("c1")));
	});

	it("reads the copy before it becomes a career: a refusal leaves nothing", async () => {
		const careers = saved();
		const from = await exported(careers);
		const refused = new Error("refused");
		await expect(
			careers.import("n1", from, {
				accept: (store) => {
					expect(store.load().position).toBe(6);
					throw refused;
				},
			}),
		).rejects.toThrow(refused);
		expect(readdirSync(folder())).toEqual(["c1.sqlite"]);
	});

	it("never writes over a career that already exists", async () => {
		const careers = saved();
		const from = await exported(careers);
		const before = readFileSync(file("c1"));
		await expect(careers.import("c1", from)).rejects.toThrow(/already/);
		expect(readFileSync(file("c1"))).toEqual(before);
	});
});

describe("refusing a file that is not a career of this build (X2, X5)", () => {
	/** Imports `from` and returns the refusal's code; nothing must remain. */
	const refusal = async (from: string, maxBytes?: number) => {
		const careers = library();
		const code = await codeOf(() =>
			careers.import("n1", from, maxBytes ? { maxBytes } : {}),
		);
		expect(existsSync(folder()) ? readdirSync(folder()) : []).toEqual(
			expect.not.arrayContaining([expect.stringMatching(/^n1/)]),
		);
		return code;
	};

	it("refuses a career of a newer schema with career-too-new", async () => {
		const from = await forged((db) =>
			db.exec(`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`),
		);
		expect(await refusal(from)).toBe("career-too-new");
	});

	it("refuses a career of newer rules with career-too-new, as opening it does (#1835)", async () => {
		const from = await forged((db) =>
			db.exec(`UPDATE meta SET sim_version = ${SIM_VERSION + 1}`),
		);
		expect(await refusal(from)).toBe("career-too-new");
	});

	it.each([
		["an empty file", ""],
		["text", "not a database"],
		["a SQLite header and nothing else", "SQLite format 3\0"],
	])("refuses %s", async (_case, bytes) => {
		const from = join(outside(), "file.rlcareer");
		writeFileSync(from, bytes);
		expect(await refusal(from)).toBe("career-invalid");
	});

	it("refuses a truncated career", async () => {
		const from = await legacy(saved());
		truncateSync(from, Math.floor(statSync(from).size / 2) + 100);
		expect(await refusal(from)).toBe("career-invalid");
	});

	it("refuses a truncated or corrupt compressed career and writes nothing", async () => {
		const from = await exported(saved());
		const bytes = readFileSync(from);
		const cut = join(outside(), "cut.rlcareer");
		writeFileSync(cut, bytes.subarray(0, Math.floor(bytes.length / 2)));
		expect(await refusal(cut)).toBe("career-invalid");
		const flipped = join(outside(), "flipped.rlcareer");
		const damaged = Buffer.from(bytes);
		const at = Math.floor(damaged.length / 2);
		damaged.writeUInt8(damaged.readUInt8(at) ^ 0xff, at);
		writeFileSync(flipped, damaged);
		expect(await refusal(flipped)).toBe("career-invalid");
		const header = join(outside(), "header.rlcareer");
		writeFileSync(header, bytes.subarray(0, 2));
		expect(await refusal(header)).toBe("career-invalid");
		const notSqlite = join(outside(), "text.rlcareer");
		writeFileSync(notSqlite, gzipSync("not a database"));
		expect(await refusal(notSqlite)).toBe("career-invalid");
	});

	it("refuses a compressed file that unpacks past the limit", async () => {
		const from = join(outside(), "bomb.rlcareer");
		writeFileSync(from, gzipSync(Buffer.alloc(2_000_000)));
		expect(statSync(from).size).toBeLessThan(10_000);
		expect(await refusal(from, 1_000_000)).toBe("career-invalid");
	});

	it("refuses a compressed career of a newer schema", async () => {
		const from = await forged((db) =>
			db.exec(`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`),
		);
		writeFileSync(from, gzipSync(readFileSync(from)));
		expect(await refusal(from)).toBe("career-too-new");
	});

	it("refuses a file larger than the limit before reading it as SQLite", async () => {
		const from = await legacy(saved());
		expect(await refusal(from, statSync(from).size - 1)).toBe("career-invalid");
	});

	it("refuses a folder, a missing file and a path that is not absolute", async () => {
		expect(await refusal(outside())).toBe("career-invalid");
		expect(await refusal(join(outside(), "missing.rlcareer"))).toBe(
			"career-invalid",
		);
		expect(await refusal("c1.rlcareer")).toBe("career-invalid");
	});

	it.skipIf(process.platform !== "linux")(
		"refuses a device without waiting for it to end",
		async () => {
			expect(await refusal("/dev/zero")).toBe("career-invalid");
		},
	);

	it.skipIf(notPosixRoot)("refuses a file it cannot read", async () => {
		const from = await exported(saved());
		chmodSync(from, 0o000);
		try {
			expect(await refusal(from)).toBe("career-invalid");
		} finally {
			chmodSync(from, 0o644);
		}
	});

	it("never runs a trigger the file brings", async () => {
		const from = await forged((db) =>
			db.exec(`CREATE TABLE pwned (n INTEGER);
				CREATE TRIGGER t AFTER UPDATE ON meta BEGIN
					INSERT INTO pwned VALUES (1); DELETE FROM facts; END`),
		);
		expect(await refusal(from)).toBe("career-invalid");
		const check = new DatabaseSync(from, { readOnly: true });
		expect(check.prepare("SELECT count(*) AS n FROM pwned").get()).toEqual({
			n: 0,
		});
		check.close();
	});

	it.each([
		["a view", "CREATE VIEW v AS SELECT * FROM facts"],
		["a table of its own", "CREATE TABLE extra (n INTEGER)"],
		["an index of its own", "CREATE INDEX i ON facts (type)"],
		["a column of more in meta", "ALTER TABLE meta ADD COLUMN extra TEXT"],
		["meta without a column", "ALTER TABLE meta DROP COLUMN team"],
		[
			"meta as a view",
			"ALTER TABLE meta RENAME TO meta_old; CREATE VIEW meta AS SELECT * FROM meta_old",
		],
	])("refuses a career with %s", async (_case, sql) => {
		expect(await refusal(await forged((db) => db.exec(sql)))).toBe(
			"career-invalid",
		);
	});

	it.each([
		["a name over 60 characters", `name = '${"x".repeat(61)}'`],
		["a game date that is not one", "game_date = 'mañana'"],
		["a content label of another kind", "content_label = 'mods'"],
	])("refuses meta with %s", async (_case, set) => {
		expect(
			await refusal(await forged((db) => db.exec(`UPDATE meta SET ${set}`))),
		).toBe("career-invalid");
	});

	// What a restore refuses, it does not keep either (#1948): a name the game
	// took must never make its own career unreadable.
	it("takes every name career.create takes", async () => {
		const { name } = careerSessionCommands.kinds["career.create"].shape;
		const path = await forged(() => {});
		const db = new DatabaseSync(path);
		const rename = db.prepare("UPDATE meta SET name = ?");
		const text = fc
			.oneof(fc.string(), fc.string({ unit: "binary" }))
			.filter((value) => name.safeParse(value).success)
			.map((value) => name.parse(value));
		try {
			await fc.assert(
				fc.property(text, (value) => {
					rename.run(value);
					expect(checkImport(path)).toMatchObject({ status: "ok" });
				}),
				{ examples: [["Mi\tcarrera"], ["a\nb"], ["x".repeat(60)]] },
			);
		} finally {
			db.close();
		}
	});

	it("refuses a meta with two rows", async () => {
		const from = await forged((db) => {
			db.exec("PRAGMA ignore_check_constraints = ON");
			db.exec(
				"INSERT INTO meta SELECT 2, schema_version, game_version, content_version, sim_version, game_date, name, ironman, team, content_label, last_opened FROM meta",
			);
		});
		expect(await refusal(from)).toBe("career-invalid");
	});
});

describe("export then import (X4)", () => {
	it("gives the same facts and state", async () => {
		let run = 0;
		await fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 1, max: 50 }), { maxLength: 8 }),
				async (adds) => {
					run += 1;
					const [from, to] = [`c${run}`, `n${run}`];
					const careers = library();
					const store = careers.create(from, newCareer());
					let { session } = firstCareer();
					for (const n of adds) {
						({ session } = persistCommand(
							store,
							toy.handle,
							session,
							add(session, n),
							snapshot,
						));
					}
					const path = join(outside(), `${from}.rlcareer`);
					await careers.export(from, path);
					store.close();
					await careers.import(to, path);
					const [imported, original] = [careers.open(to), careers.open(from)];
					expect(imported.load()).toEqual(original.load());
					imported.close();
					original.close();
				},
			),
			{ numRuns: 20 },
		);
	});
});
