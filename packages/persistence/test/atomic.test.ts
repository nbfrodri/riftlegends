import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { writeAtomic } from "../atomic";
import { tempDir } from "./toy";

// #973: every file the app writes goes through one helper. It writes under a
// temporary name of its own, unique, in the target's folder, syncs it and
// renames it into place. It removes only what it created: a file the user had
// there, whatever its name, stays as it was.

const root = tempDir();
const target = () => join(root(), "career.rlcareer");

/** The files a user could have next to the target, with names a writer might pick. */
const neighbours = [
	"career.rlcareer.part",
	"career.rlcareer.part-journal",
	"career.rlcareer.part-wal",
	"career.rlcareer.tmp",
	".career.rlcareer.tmp",
];
const placeNeighbours = () => {
	for (const name of neighbours) writeFileSync(join(root(), name), name);
};
const expectNeighbours = () => {
	for (const name of neighbours)
		expect(readFileSync(join(root(), name), "utf8")).toBe(name);
};

describe("writing a file atomically (#973)", () => {
	it("writes the file and leaves nothing else", () => {
		writeAtomic(target(), (path) => writeFileSync(path, "new"));
		expect(readFileSync(target(), "utf8")).toBe("new");
		expect(readdirSync(root())).toEqual(["career.rlcareer"]);
	});

	it("writes under a temporary name in the same folder, never the target's", () => {
		let temporary = "";
		writeAtomic(target(), (path) => {
			temporary = path;
			writeFileSync(path, "new");
		});
		expect(join(temporary, "..")).toBe(root());
		expect(temporary).not.toBe(target());
		expect(neighbours.map((name) => join(root(), name))).not.toContain(
			temporary,
		);
	});

	it("gives each write its own temporary name", async () => {
		const names = new Set<string>();
		await Promise.all(
			[1, 2, 3].map((n) =>
				writeAtomic(target(), async (path) => {
					names.add(path);
					writeFileSync(path, String(n));
				}),
			),
		);
		expect(names.size).toBe(3);
	});

	it("replaces the target once whole and keeps the user's other files", async () => {
		placeNeighbours();
		writeFileSync(target(), "old");
		writeAtomic(target(), (path) => writeFileSync(path, "sync"));
		expect(readFileSync(target(), "utf8")).toBe("sync");
		await writeAtomic(target(), async (path) => writeFileSync(path, "async"));
		expect(readFileSync(target(), "utf8")).toBe("async");
		expectNeighbours();
		expect(readdirSync(root()).sort()).toEqual(
			[...neighbours, "career.rlcareer"].sort(),
		);
	});

	it("leaves the target as it was when the write fails midway", async () => {
		placeNeighbours();
		writeFileSync(target(), "old");
		expect(() =>
			writeAtomic(target(), (path) => {
				writeFileSync(path, "half");
				writeFileSync(`${path}-journal`, "its journal");
				throw new Error("disk full");
			}),
		).toThrow("disk full");
		await expect(
			writeAtomic(target(), async (path) => {
				writeFileSync(path, "half");
				throw new Error("disk full");
			}),
		).rejects.toThrow("disk full");
		expect(readFileSync(target(), "utf8")).toBe("old");
		expectNeighbours();
		expect(readdirSync(root()).sort()).toEqual(
			[...neighbours, "career.rlcareer"].sort(),
		);
	});

	it("leaves the target and the folder as they were when the rename fails", () => {
		placeNeighbours();
		// A folder where the file goes: the rename cannot replace it.
		mkdirSync(target());
		writeFileSync(join(target(), "inside"), "kept");
		expect(() =>
			writeAtomic(target(), (path) => writeFileSync(path, "new")),
		).toThrow();
		expect(readFileSync(join(target(), "inside"), "utf8")).toBe("kept");
		expectNeighbours();
		expect(readdirSync(root()).sort()).toEqual(
			[...neighbours, "career.rlcareer"].sort(),
		);
	});
});
