import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { careerLibrary, persistCommand } from "../index";
import {
	add,
	firstCareer,
	label,
	snapshot,
	storedFacts,
	tempDir,
	toy,
} from "./toy";

// #1835: a delete that cannot remove the career's file, as when another
// program holds it on Windows. Linux deletes an open file, so the removal is
// refused here.

const held = vi.hoisted(() => ({ path: undefined as string | undefined }));
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		rmSync: (...args: Parameters<typeof fs.rmSync>) => {
			if (args[0] === held.path)
				throw Object.assign(new Error("busy"), { code: "EBUSY" });
			fs.rmSync(...args);
		},
	};
});

const root = tempDir();
const folder = () => join(root(), "careers");
const file = (id: string) => join(folder(), `${id}.sqlite`);
const backups = () => join(folder(), "backups");

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	held.path = undefined;
	vi.restoreAllMocks();
});

/**
 * Career `id` as a killed process leaves it: its last save only in the log.
 * Returns its facts.
 */
const killed = (id: string) => {
	const source = join(root(), "running");
	const careers = careerLibrary(source);
	const { session, career } = firstCareer();
	const store = careers.create(id, { ...career, label });
	persistCommand(store, toy.handle, session, add(session, 1), snapshot);
	mkdirSync(folder(), { recursive: true });
	for (const suffix of ["", "-wal"])
		copyFileSync(
			join(source, `${id}.sqlite${suffix}`),
			`${file(id)}${suffix}`,
		);
	const facts = storedFacts(join(source, `${id}.sqlite`));
	store.close();
	return facts;
};

describe("a delete whose career file another program holds (#1835)", () => {
	it("D6 keeps the log with the last saves when the player's delete fails", async () => {
		const facts = killed("c1");
		const careers = careerLibrary(folder());
		held.path = file("c1");
		await expect(careers.remove("c1")).rejects.toMatchObject({ code: "EBUSY" });
		held.path = undefined;
		expect(storedFacts(file("c1"))).toEqual(facts);
	});

	it("D5 a delete a start cannot finish hides the career until a later start does", async () => {
		killed("c1");
		mkdirSync(join(backups(), ".deleting-c1"), { recursive: true });
		held.path = file("c1");
		const careers = careerLibrary(folder());
		careers.removeLeftovers();

		const before = readFileSync(file("c1"));
		const unknown = expect.objectContaining({ code: "unknown-career" });
		expect(careers.list()).toEqual([]);
		expect(() => careers.open("c1")).toThrowError(unknown);
		expect(() => careers.backups("c1")).toThrowError(unknown);
		await expect(careers.restore("c1", "safety")).rejects.toThrowError(unknown);
		await expect(careers.remove("c1")).rejects.toThrowError(unknown);
		await expect(
			careers.export("c1", join(root(), "out.rlcareer")),
		).rejects.toThrowError(unknown);
		expect(existsSync(join(root(), "out.rlcareer"))).toBe(false);
		expect(readFileSync(file("c1")).equals(before)).toBe(true);

		held.path = undefined;
		careerLibrary(folder()).removeLeftovers();
		expect(readdirSync(folder())).toEqual(["backups"]);
		expect(readdirSync(backups())).toEqual([]);
	});

	it.each(["-wal", "mark"])(
		"D6 a delete that already removed the career is done, and the next start sweeps its %s",
		async (left) => {
			killed("c1");
			const careers = careerLibrary(folder());
			held.path =
				left === "mark"
					? join(backups(), ".deleting-c1")
					: `${file("c1")}${left}`;
			await careers.remove("c1");
			expect(careers.list()).toEqual([]);

			held.path = undefined;
			careerLibrary(folder()).removeLeftovers();
			expect(readdirSync(folder())).toEqual(["backups"]);
			expect(readdirSync(backups())).toEqual([]);
		},
	);
});
