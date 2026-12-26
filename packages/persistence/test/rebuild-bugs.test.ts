import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { projectFacts } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type CareerStore, careerLibrary } from "../index";
import { firstCareer, label, peek, tempDir } from "./toy";

// #2070: a bug of the fold is not damage of the career, even when it throws
// what an unreadable row does, and neither is a cache that cannot be read.

vi.mock("@rift-legends/core", async (importOriginal) => {
	const core = await importOriginal<typeof import("@rift-legends/core")>();
	return { ...core, projectFacts: vi.fn(core.projectFacts) };
});
afterEach(() => vi.mocked(projectFacts).mockReset());

const folder = tempDir();
const file = () => join(folder(), "c1.sqlite");

/** A closed career whose projections `sql` changes. */
const changed = async (sql: string) => {
	const { projectFacts: fold } =
		await vi.importActual<typeof import("@rift-legends/core")>(
			"@rift-legends/core",
		);
	vi.mocked(projectFacts).mockImplementation(fold);
	const careers = careerLibrary(folder());
	careers.create("c1", { ...firstCareer().career, label }).close();
	const db = new DatabaseSync(file());
	db.exec(sql);
	db.close();
	return careers;
};

describe("what is not damage of a career whose projections are rebuilt", () => {
	it("a ZodError of the fold", async () => {
		const careers = await changed("UPDATE projections_meta SET version = 0");
		vi.mocked(projectFacts).mockImplementation(() => {
			throw new z.ZodError([]);
		});
		const before = readFileSync(file());

		expect(() => careers.open("c1", (store) => store.load())).toThrow(
			z.ZodError,
		);
		expect(() => careers.check("c1", (store) => store.load())).toThrow(
			z.ZodError,
		);
		expect(careers.list()).toMatchObject([{ id: "c1", status: "ok" }]);
		expect(readFileSync(file()).equals(before)).toBe(true);
	});

	// The file is to blame only if a restore would not take it either.
	it("unless the file is not sound", async () => {
		const careers = await changed(
			`UPDATE projections_meta SET version = 0;
			CREATE INDEX extra ON facts (type)`,
		);
		vi.mocked(projectFacts).mockImplementation(() => {
			throw new TypeError("a bug");
		});
		expect(careers.check("c1", (store) => store.load())).toBe("damaged");
	});

	it("a bug of the reader, even if the file is not sound", async () => {
		const careers = await changed("CREATE INDEX extra ON facts (type)");
		const buggy = () => {
			throw new TypeError("a bug");
		};
		expect(() => careers.check("c1", buggy)).toThrow(TypeError);
	});

	it("a move it cannot read", async () => {
		const careers = await changed(
			`INSERT INTO projections_moves
			VALUES (0, 2026, 0, 'someone', 'staff', NULL, NULL, '{', NULL)`,
		);
		const read = (store: CareerStore) => {
			expect(store.moves()).toEqual([]);
		};
		expect(careers.check("c1", read)).toBe("ok");
		careers.open("c1", read).close();
	});

	// The copy is refused all the same, but the log says why (#1160).
	it("a bug that refuses an import and a copy, which it logs", async () => {
		const careers = await changed("SELECT 1");
		const copies = join(folder(), "backups", "c1");
		mkdirSync(copies, { recursive: true });
		copyFileSync(file(), join(copies, "month-2026-01.sqlite"));
		const db = new DatabaseSync(join(copies, "month-2026-01.sqlite"));
		db.exec("UPDATE projections_meta SET version = 0");
		db.close();
		const bug = new TypeError("a bug");
		vi.mocked(projectFacts).mockImplementation(() => {
			throw bug;
		});
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			await expect(careers.import("c2", file())).rejects.toMatchObject({
				code: "career-invalid",
			});
			await expect(
				careers.restore("c1", "month-2026-01"),
			).rejects.toMatchObject({ code: "unknown-backup" });
			expect(log.mock.calls.map(([, error]) => error)).toEqual([bug, bug]);
		} finally {
			log.mockRestore();
		}
	});

	it.each(["{", "{}"])("a saved context that is %s", async (context) => {
		const careers = await changed(
			`UPDATE projections_meta SET context = '${context}'`,
		);
		expect(careers.check("c1", (store) => store.load())).toBe("ok");
		careers.open("c1", (store) => store.load()).close();
		expect(
			peek(file(), (db) =>
				db.prepare("SELECT context FROM projections_meta").get(),
			),
		).toEqual({ context: null });
	});
});
