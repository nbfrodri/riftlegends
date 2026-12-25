import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { projectFacts } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { careerLibrary } from "../index";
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
