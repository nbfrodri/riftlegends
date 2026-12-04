import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { openCareer, persistCommand } from "../index";
import {
	add,
	created,
	emit,
	peek,
	snapshot,
	storedFacts,
	tempDir,
	toy,
} from "./toy";

// Plan 28, G3 (#811): a career is written ahead in WAL. Closing it moves the
// log into the file and leaves only `<id>.sqlite`; a process killed before
// closing leaves the log, and the career reopens at its last COMMIT.
// #845: also when it dies in the middle of a command.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

/** Plays `count` commands on a new career; returns its store and position. */
function played(count: number) {
	let { store, session } = created(file());
	for (let i = 0; i < count; i++)
		session = persistCommand(
			store,
			toy.handle,
			session,
			add(session, i + 1),
			snapshot,
		).session;
	return { store, session, position: session.position };
}

describe("closing a career (G3)", () => {
	it("keeps the open career in WAL", () => {
		const { store } = played(2);
		expect(existsSync(`${file()}-wal`)).toBe(true);
		expect(
			peek(file(), (db) => db.prepare("PRAGMA journal_mode").get()),
		).toEqual({ journal_mode: "wal" });
		store.close();
	});

	it("checkpoints the log and leaves only the career's file", () => {
		const { store, position } = played(3);
		store.close();
		expect(readdirSync(dir())).toEqual(["career.sqlite"]);
		const reopened = openCareer(file());
		expect(reopened.load().position).toBe(position);
		reopened.close();
	});

	it("reopens at the last COMMIT when the process died without closing", () => {
		const { store, position } = played(3);
		// What a killed process leaves on disk: the file and its log.
		const crashed = join(dir(), "crashed");
		mkdirSync(crashed);
		for (const suffix of ["", "-wal"])
			copyFileSync(
				`${file()}${suffix}`,
				join(crashed, `career.sqlite${suffix}`),
			);
		store.close();
		const reopened = openCareer(join(crashed, "career.sqlite"));
		expect(reopened.load().position).toBe(position);
		reopened.close();
	});

	it("reopens at the last COMMIT when the process died in the middle of a command", () => {
		const { store, session, position } = played(2);
		const walBefore = statSync(`${file()}-wal`).size;
		// What a process killed mid-command leaves: its facts are written but
		// not committed. They outgrow SQLite's page cache (about 8 MB), so
		// SQLite has already spilled them to the log, without a COMMIT frame.
		const crashed = join(dir(), "crashed");
		const prepare = DatabaseSync.prototype.prepare;
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(function (this: DatabaseSync, sql: string) {
				if (sql.startsWith("UPDATE meta")) {
					mkdirSync(crashed);
					for (const suffix of ["", "-wal"])
						copyFileSync(
							`${file()}${suffix}`,
							join(crashed, `career.sqlite${suffix}`),
						);
				}
				return prepare.call(this, sql);
			});
		const big = Array.from({ length: 2_000 }, (_, i) => ({
			i,
			blob: "x".repeat(5_000),
		}));
		try {
			persistCommand(store, toy.handle, session, emit(session, big), snapshot);
		} finally {
			spy.mockRestore();
		}
		store.close();

		const log = statSync(join(crashed, "career.sqlite-wal")).size;
		expect(log).toBeGreaterThan(walBefore + 8 * 1024 * 1024);
		const reopened = openCareer(join(crashed, "career.sqlite"));
		expect(reopened.load().position).toBe(position);
		reopened.close();
		expect(
			storedFacts(join(crashed, "career.sqlite")).filter(
				(fact) => fact.type === "toy.x",
			),
		).toEqual([]);
	});
});
