import {
	copyFileSync,
	mkdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	type CareerFile,
	type CareerLibrary,
	careerLibrary,
	recordOf,
} from "../index";
import { copyAhead, readAhead } from "../read-ahead";
import { isBeingRead } from "../snapshot";
import { add, firstCareer, label, snapshot, tempDir, toy } from "./toy";

// #1966: opening a career reads its file ahead of `quick_check`, which reads
// every page of it in an order the disk is slow at. So does restoring a copy,
// with the career and with each copy it makes to check (#1978).

vi.mock("../read-ahead", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../read-ahead")>();
	return {
		readAhead: vi.fn(actual.readAhead),
		copyAhead: vi.fn(actual.copyAhead),
	};
});

const root = tempDir();

describe("reading a file ahead", () => {
	it("reads all of it, however large", () => {
		const path = join(root(), "file");
		writeFileSync(path, Buffer.alloc(3 * 1024 * 1024 + 7));
		expect(readAhead(path)).toBe(statSync(path).size);
	});

	it("leaves what fails for SQLite to tell", () => {
		expect(readAhead(join(root(), "missing"))).toBe(0);
		mkdirSync(join(root(), "folder"));
		expect(readAhead(join(root(), "folder"))).toBe(0);
	});

	it("copies a file and reads the copy", () => {
		const [from, to] = [join(root(), "from"), join(root(), "to")];
		writeFileSync(from, "a career");
		expect(copyAhead(from, to)).toBe(8);
		expect(readFileSync(to, "utf8")).toBe("a career");
	});

	it("throws what fails when it copies", () => {
		expect(() =>
			copyAhead(join(root(), "missing"), join(root(), "to")),
		).toThrow("ENOENT");
	});
});

const january = { ...firstCareer().career, label };

const libraryWith = (id: string) => {
	const careers = careerLibrary(join(root(), "careers"));
	const open = careers.create(id, january);
	return { careers, open, path: join(root(), "careers", `${id}.sqlite`) };
};

describe("restoring a copy", () => {
	/** A closed career with one copy, and the files read ahead from now on. */
	const withCopy = () => {
		const { careers, open, path } = libraryWith("c1");
		open.close();
		const dir = join(root(), "careers", "backups", "c1");
		mkdirSync(dir, { recursive: true });
		const copy = join(dir, "month-2026-01.sqlite");
		copyFileSync(path, copy);
		vi.mocked(readAhead).mockClear();
		vi.mocked(copyAhead).mockClear();
		return { careers, path, copy };
	};

	it("reads ahead the career and the copy that takes its place", async () => {
		const { careers, path, copy } = withCopy();
		await careers.restore("c1", "month-2026-01");
		expect(vi.mocked(readAhead).mock.calls).toEqual([[path]]);
		expect(vi.mocked(copyAhead).mock.calls.map(([from]) => from)).toEqual([
			copy,
		]);
	});

	it("reads ahead the career it only checks", () => {
		const { careers, path } = withCopy();
		careers.check("c1");
		expect(vi.mocked(readAhead).mock.calls).toEqual([[path]]);
	});

	it("does not touch the file of a career a session has open", () => {
		const { careers } = withCopy();
		const open = careers.open("c1");
		vi.mocked(readAhead).mockClear();
		careers.check("c1");
		expect(readAhead).not.toHaveBeenCalled();
		open.close();
	});

	it("does not touch the file while an export reads it", async () => {
		const { careers } = withCopy();
		const exporting = careers.export("c1", join(root(), "c1.rlcareer"));
		careers.check("c1");
		expect(readAhead).not.toHaveBeenCalled();
		await exporting;
	});
});

describe("opening a career", () => {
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

	// Closing a file drops the locks SQLite has on it in this process: with a
	// reader alive, another program could then delete the log in use.
	describe("while another connection of this process reads it", () => {
		/** Saves the first of February, which starts the copy of its month. */
		const startCopy = (open: CareerFile) => {
			const { session } = firstCareer();
			const next = toy.handle(session, add(session, 2)).session;
			open.save({
				...recordOf(next, snapshot, session.state),
				gameDate: "2026-02-01",
			});
		};
		/** Once no worker reads it, opening it reads it ahead again. */
		const readsAheadAfter = async (careers: CareerLibrary, path: string) => {
			await vi.waitFor(() => expect(isBeingRead(path)).toBe(false));
			careers.open("c1").close();
			expect(readAhead).toHaveBeenCalledTimes(1);
		};

		it("does not touch it for a copy of the last session", async () => {
			const { careers, open, path } = libraryWith("c1");
			startCopy(open);
			open.close();
			vi.mocked(readAhead).mockClear();
			careers.open("c1").close();
			expect(readAhead).not.toHaveBeenCalled();
			await careers.settled();
			await readsAheadAfter(careers, path);
		});

		it("does not touch it for a copy of an earlier session", async () => {
			const { careers, open, path } = libraryWith("c1");
			startCopy(open);
			open.close();
			vi.mocked(readAhead).mockClear();
			careers.open("c1").close();
			careers.open("c1").close();
			careers.open("c1").close();
			expect(readAhead).not.toHaveBeenCalled();
			await careers.settled();
			await readsAheadAfter(careers, path);
		});

		it("does not touch it for an export", async () => {
			const { careers, open, path } = libraryWith("c1");
			open.close();
			vi.mocked(readAhead).mockClear();
			const exporting = careers.export("c1", join(root(), "c1.rlcareer"));
			careers.open("c1").close();
			expect(readAhead).not.toHaveBeenCalled();
			await exporting;
			await readsAheadAfter(careers, path);
		});
	});
});
