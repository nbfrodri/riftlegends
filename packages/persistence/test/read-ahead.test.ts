import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { careerLibrary, recordOf } from "../index";
import { readAhead } from "../read-ahead";
import { add, firstCareer, label, snapshot, tempDir, toy } from "./toy";

// #1966: opening a career reads its file ahead of `quick_check`, which reads
// every page of it in an order the disk is slow at.

vi.mock("../read-ahead", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../read-ahead")>();
	return { readAhead: vi.fn(actual.readAhead) };
});

const root = tempDir();

describe("reading a file ahead", () => {
	it("reads all of it, however large", () => {
		const path = join(root(), "file");
		writeFileSync(path, Buffer.alloc(9 * 1024 * 1024 + 7));
		expect(readAhead(path)).toBe(statSync(path).size);
	});

	it("leaves what fails for SQLite to tell", () => {
		expect(readAhead(join(root(), "missing"))).toBe(0);
		mkdirSync(join(root(), "folder"));
		expect(readAhead(join(root(), "folder"))).toBe(0);
	});
});

describe("opening a career", () => {
	const january = { ...firstCareer().career, label };

	const libraryWith = (id: string) => {
		const careers = careerLibrary(join(root(), "careers"));
		const open = careers.create(id, january);
		return { careers, open, path: join(root(), "careers", `${id}.sqlite`) };
	};

	it("reads its file ahead", () => {
		const { careers, open, path } = libraryWith("c1");
		open.close();
		vi.mocked(readAhead).mockClear();
		careers.open("c1").close();
		expect(vi.mocked(readAhead).mock.calls).toEqual([[path]]);
	});

	it("does not touch the file of one a session has open", () => {
		const { careers, open } = libraryWith("c1");
		vi.mocked(readAhead).mockClear();
		expect(() => careers.open("c1")).toThrow("career-busy");
		expect(readAhead).not.toHaveBeenCalled();
		open.close();
	});

	it("does not touch the file while a copy of it is still read", async () => {
		const { careers, open } = libraryWith("c1");
		const { session } = firstCareer();
		const next = toy.handle(session, add(session, 2)).session;
		open.save({
			...recordOf(next, snapshot, session.state),
			gameDate: "2026-02-01",
		});
		open.close();
		vi.mocked(readAhead).mockClear();
		const reopened = careers.open("c1");
		expect(readAhead).not.toHaveBeenCalled();
		reopened.close();
		await careers.settled();
		careers.open("c1").close();
		expect(readAhead).toHaveBeenCalledTimes(1);
	});
});
