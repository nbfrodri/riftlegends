import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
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
// program holds it on Windows, or whose mark the disk cannot read or move.
// Linux deletes an open file, so each call is refused here.

/** The path each call of `node:fs` refuses, if any. */
const refused = vi.hoisted(
	(): { rm?: string; rename?: string; readdir?: string } => ({}),
);
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	const refuse = (code: string, path: unknown, held: string | undefined) => {
		if (held !== undefined && path === held)
			throw Object.assign(new Error(code), { code });
	};
	return {
		...fs,
		rmSync: (...args: Parameters<typeof fs.rmSync>) => {
			refuse("EBUSY", args[0], refused.rm);
			fs.rmSync(...args);
		},
		renameSync: (...args: Parameters<typeof fs.renameSync>) => {
			refuse("EPERM", args[0], refused.rename);
			fs.renameSync(...args);
		},
		readdirSync: ((...args: Parameters<typeof fs.readdirSync>) => {
			refuse("EACCES", args[0], refused.readdir);
			return fs.readdirSync(...args);
		}) as typeof fs.readdirSync,
	};
});

const root = tempDir();
const folder = () => join(root(), "careers");
const file = (id: string) => join(folder(), `${id}.sqlite`);
const backups = () => join(folder(), "backups");
const mark = () => join(backups(), ".deleting-c1");
/** Nothing is refused any more: the disk or the other program is back. */
const allowAll = () => {
	for (const call of ["rm", "rename", "readdir"] as const) delete refused[call];
};

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	allowAll();
	vi.restoreAllMocks();
});

/**
 * Career `id` as a killed process leaves it: its last save only in the log.
 * Returns its facts and its session.
 */
const killed = (id: string) => {
	const source = join(root(), "running");
	const careers = careerLibrary(source);
	const first = firstCareer();
	const store = careers.create(id, { ...first.career, label });
	const { session } = persistCommand(
		store,
		toy.handle,
		first.session,
		add(first.session, 1),
		snapshot,
	);
	mkdirSync(folder(), { recursive: true });
	for (const suffix of ["", "-wal"])
		copyFileSync(join(source, `${id}.sqlite${suffix}`), `${file(id)}${suffix}`);
	const facts = storedFacts(join(source, `${id}.sqlite`));
	store.close();
	return { facts, session };
};

/** Writes a copy of `c1` in `dir`, its folder of copies or its mark. */
const copyIn = (dir: string, name: string) => {
	mkdirSync(dir, { recursive: true });
	copyFileSync(file("c1"), join(dir, `${name}.sqlite`));
};

/** Opens `c1` where `session` left it, plays a day and returns its facts. */
const playOn = (session: ReturnType<typeof killed>["session"]) => {
	const store = careerLibrary(folder()).open("c1");
	persistCommand(store, toy.handle, session, add(session, 2), snapshot);
	store.close();
	return storedFacts(file("c1"));
};

const start = () => careerLibrary(folder()).removeLeftovers();
const listed = () =>
	careerLibrary(folder())
		.list()
		.map(({ id }) => id);

describe("a delete whose career file stays (#1835)", () => {
	it("D6 keeps the log with the last saves when the player's delete fails", async () => {
		const { facts } = killed("c1");
		refused.rm = file("c1");
		await expect(careerLibrary(folder()).remove("c1")).rejects.toMatchObject({
			code: "EBUSY",
		});
		allowAll();
		expect(storedFacts(file("c1"))).toEqual(facts);
	});

	it("D5 a start gives a marked career its copies back instead of deleting it", () => {
		const { facts, session } = killed("c1");
		copyIn(mark(), "safety");

		start();

		expect(listed()).toEqual(["c1"]);
		expect(readdirSync(backups())).toEqual(["c1"]);
		expect(readdirSync(join(backups(), "c1"))).toEqual(["safety.sqlite"]);
		expect(storedFacts(file("c1"))).toEqual(facts);
		const played = playOn(session);
		start();
		expect(storedFacts(file("c1"))).toEqual(played);
	});

	it("never deletes what was played while no start could read the mark", () => {
		const { session } = killed("c1");
		copyIn(mark(), "safety");
		refused.readdir = backups();
		start();
		const played = playOn(session);

		allowAll();
		start();

		expect(listed()).toEqual(["c1"]);
		expect(storedFacts(file("c1"))).toEqual(played);
		expect(careerLibrary(folder()).backups("c1")).toHaveLength(1);
	});

	it("keeps the career when the delete fails and so does its rollback", async () => {
		const { facts } = killed("c1");
		copyIn(join(backups(), "c1"), "safety");
		refused.rm = file("c1");
		refused.rename = mark();
		await expect(careerLibrary(folder()).remove("c1")).rejects.toMatchObject({
			code: "EBUSY",
		});
		expect(readdirSync(backups())).toEqual([".deleting-c1"]);

		allowAll();
		start();

		expect(listed()).toEqual(["c1"]);
		expect(storedFacts(file("c1"))).toEqual(facts);
		expect(careerLibrary(folder()).backups("c1")).toHaveLength(1);
	});

	it("gives back the copies a career has not made again since", () => {
		killed("c1");
		copyIn(mark(), "month-2026-01");
		copyIn(mark(), "safety");
		copyIn(join(backups(), "c1"), "safety");
		const since = statSync(join(backups(), "c1", "safety.sqlite")).ino;

		start();

		expect(readdirSync(join(backups(), "c1")).sort()).toEqual([
			"month-2026-01.sqlite",
			"safety.sqlite",
		]);
		expect(statSync(join(backups(), "c1", "safety.sqlite")).ino).toBe(since);
		expect(listed()).toEqual(["c1"]);
	});

	it.each(["-wal", "mark"])(
		"D6 a delete that already removed the career is done, and the next start sweeps its %s",
		async (left) => {
			killed("c1");
			refused.rm = left === "mark" ? mark() : `${file("c1")}${left}`;
			await careerLibrary(folder()).remove("c1");
			expect(listed()).toEqual([]);

			allowAll();
			start();
			expect(readdirSync(folder())).toEqual(["backups"]);
			expect(readdirSync(backups())).toEqual([]);
		},
	);
});
