import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openCareer, persistCommand } from "../index";
import { add, created, peek, snapshot, tempDir, toy } from "./toy";

// Plan 28, G3 (#811): a career is written ahead in WAL. Closing it moves the
// log into the file and leaves only `<id>.sqlite`; a process killed before
// closing leaves the log, and the career reopens at its last COMMIT.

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
	return { store, position: session.position };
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
});
