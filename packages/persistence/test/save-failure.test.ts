import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { type CareerStore, persistCommand, saveFailure } from "../index";
import { add, created, snapshot, storedFacts, tempDir, toy } from "./toy";

// Plan 28, G2 (#811): a write that fails because of the disk answers
// `save-failed` with its reason in words, and the career stays as it was
// last saved. Real SQLite and file system errors, not made-up ones.

const dir = tempDir();
const posix = process.platform !== "win32";

/** Catches what `write` throws. */
const thrown = (write: () => void) => {
	try {
		write();
	} catch (error) {
		return error;
	}
	throw new Error("nothing was thrown");
};

/** What SQLite throws when the file cannot grow, as with a full disk. */
function fullDisk() {
	const db = new DatabaseSync(join(dir(), "full.sqlite"));
	try {
		db.exec("CREATE TABLE t (x TEXT)");
		db.exec("PRAGMA max_page_count = 3");
		return thrown(() => {
			for (;;) db.prepare("INSERT INTO t VALUES (?)").run("x".repeat(4096));
		});
	} finally {
		db.close();
	}
}

/** What SQLite throws when it writes a file without permission. */
function readOnlyFile() {
	const path = join(dir(), "read-only.sqlite");
	const setup = new DatabaseSync(path);
	setup.exec("CREATE TABLE t (x TEXT)");
	setup.close();
	chmodSync(path, 0o444);
	const db = new DatabaseSync(path);
	try {
		return thrown(() => db.exec("INSERT INTO t VALUES ('x')"));
	} finally {
		db.close();
		chmodSync(path, 0o644);
	}
}

/** Runs `write` inside a folder that cannot be written. */
function inReadOnlyFolder(name: string, write: (folder: string) => void) {
	const folder = join(dir(), name);
	mkdirSync(folder);
	chmodSync(folder, 0o555);
	try {
		return thrown(() => write(folder));
	} finally {
		chmodSync(folder, 0o755);
	}
}

describe("saveFailure: the reason of a failed write (G2)", () => {
	it("says the disk is full", () => {
		expect(saveFailure(fullDisk())).toBe("disk-full");
	});

	it.runIf(process.platform === "linux")(
		"says the disk is full when the file system has no space",
		() => {
			expect(saveFailure(thrown(() => writeFileSync("/dev/full", "x")))).toBe(
				"disk-full",
			);
		},
	);

	it("says the career cannot be written", () => {
		expect(saveFailure(readOnlyFile())).toBe("read-only");
	});

	it.runIf(posix)("says a read-only folder cannot be written", () => {
		const opened = inReadOnlyFolder("open", (folder) => {
			new DatabaseSync(join(folder, "career.sqlite")).exec(
				"CREATE TABLE t (x)",
			);
		});
		const made = inReadOnlyFolder("mkdir", (folder) =>
			mkdirSync(join(folder, "careers"), { recursive: true }),
		);
		expect([saveFailure(opened), saveFailure(made)]).toEqual([
			"read-only",
			"read-only",
		]);
	});

	// Windows answers EBUSY for a career file another program holds, as when
	// deleting or restoring it (#1160). Linux has no way to cause it here.
	it("says a file another program holds cannot be written", () => {
		const busy = Object.assign(
			new Error("EBUSY: resource busy or locked, unlink 'career.sqlite'"),
			{ code: "EBUSY", errno: -4082, syscall: "unlink" },
		);
		expect(saveFailure(busy)).toBe("read-only");
	});

	it("is not the disk's for a broken rule or a bug: those still throw", () => {
		const db = new DatabaseSync(":memory:");
		db.exec("CREATE TABLE t (x INTEGER PRIMARY KEY)");
		db.exec("INSERT INTO t VALUES (1)");
		const constraint = thrown(() => db.exec("INSERT INTO t VALUES (1)"));
		db.close();
		expect(saveFailure(constraint)).toBeUndefined();
		expect(saveFailure(new Error("disk full"))).toBeUndefined();
		expect(saveFailure("disk full")).toBeUndefined();
	});
});

describe("a command whose save fails (G2)", () => {
	/** The career's store, whose next save fails with `error` once. */
	const failingOnce = (store: CareerStore, error: unknown): CareerStore => {
		let failed = false;
		return {
			...store,
			save: (record) => {
				if (failed) return store.save(record);
				failed = true;
				throw error;
			},
		};
	};

	it("answers save-failed, keeps the saved session and is retried by the next command", () => {
		const { store, session } = created(join(dir(), "career.sqlite"));
		const facts = storedFacts(join(dir(), "career.sqlite"));
		const failing = failingOnce(store, fullDisk());

		const failed = persistCommand(
			failing,
			toy.handle,
			session,
			add(session, 5),
			snapshot,
		);
		expect(failed.response).toEqual({
			ok: false,
			error: { code: "save-failed", params: { reason: "disk-full" } },
		});
		expect(failed.session).toBe(session);
		expect(storedFacts(join(dir(), "career.sqlite"))).toEqual(facts);

		const retried = persistCommand(
			failing,
			toy.handle,
			failed.session,
			add(failed.session, 5),
			snapshot,
		);
		store.close();
		expect(retried.response).toMatchObject({ ok: true, position: 4 });
		expect(storedFacts(join(dir(), "career.sqlite"))).toHaveLength(4);
	});
});
