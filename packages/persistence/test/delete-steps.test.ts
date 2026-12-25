import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import * as fc from "fast-check";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { careerLibrary } from "../index";
import { tempDir } from "./toy";

// #1835: a delete and a start, cut at every step. While the career's file
// exists, every copy it had exists too, in its folder or in the mark of the
// delete; and once the disk works, a start leaves all or nothing. A call that
// fails from one point on leaves the disk as a process that died there.

/** Which calls of `node:fs` fail, counted from the last `during`. */
const disk = vi.hoisted(() => ({
	calls: 0,
	fails: (_call: number): boolean => false,
}));
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	const step =
		<A extends unknown[], R>(run: (...args: A) => R) =>
		(...args: A): R => {
			if (disk.fails(disk.calls++))
				throw Object.assign(new Error("disk"), { code: "EIO" });
			return run(...args);
		};
	return {
		...fs,
		lstatSync: step(fs.lstatSync as (...args: unknown[]) => unknown),
		readdirSync: step(fs.readdirSync as (...args: unknown[]) => unknown),
		mkdirSync: step(fs.mkdirSync as (...args: unknown[]) => unknown),
		renameSync: step(fs.renameSync),
		rmdirSync: step(fs.rmdirSync),
		rmSync: step(fs.rmSync),
		// A process that dies loses nothing it wrote, and the disk is slow.
		fsyncSync: () => {},
	};
});

const works = () => false;
/** Runs `run` with a disk that `fails`; returns the calls it made. */
const during = async (
	fails: (call: number) => boolean,
	run: () => Promise<void> | void,
) => {
	disk.calls = 0;
	disk.fails = fails;
	try {
		await run();
	} finally {
		disk.fails = works;
	}
	return disk.calls;
};

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	disk.fails = works;
	vi.restoreAllMocks();
});

const root = tempDir();
const TEMPORARY = `.c1.sqlite.${"0".repeat(16)}`;

/** Each case: the copies in their folder and those an older mark holds. */
const cases = {
	"no older mark": { folder: ["safety", "month-2026-02"], mark: undefined },
	"an older mark": { folder: undefined, mark: ["safety", "month-2026-01"] },
	"an older mark and copies since": {
		folder: ["safety", "month-2026-02"],
		mark: ["safety", "month-2026-01"],
	},
	"an older mark with the undo of a restore": {
		folder: ["month-2026-02"],
		mark: ["month-2026-01", "undo"],
	},
} as const;

const setUp = ({ folder, mark }: (typeof cases)[keyof typeof cases]) => {
	const dir = mkdtempSync(join(root(), "careers-"));
	const kept = new Map<string, string>();
	// The mark first: a copy the career made again since is the one to keep.
	for (const [name, copies] of [
		[".deleting-c1", mark],
		["c1", folder],
	] as const) {
		if (!copies) continue;
		mkdirSync(join(dir, "backups", name), { recursive: true });
		for (const copy of copies) {
			const file = copy === "undo" ? `${TEMPORARY}.undo` : `${copy}.sqlite`;
			writeFileSync(join(dir, "backups", name, file), `${copy} of ${name}`);
			kept.set(copy, `${copy} of ${name}`);
			if (copy === "undo") writeFileSync(join(dir, `${TEMPORARY}.tmp`), "new");
		}
	}
	writeFileSync(join(dir, "c1.sqlite"), "career");
	return { dir, kept: [...kept.values()].sort() };
};

const contents = (dir: string) =>
	existsSync(dir)
		? readdirSync(dir).map((name) => readFileSync(join(dir, name), "utf8"))
		: [];

/** The copies the career still has, wherever they are. */
const copiesOf = (dir: string) => [
	...contents(join(dir, "backups", "c1")),
	...contents(join(dir, "backups", ".deleting-c1")),
];

const steps = {
	delete: async (dir: string) => {
		const file = join(dir, "c1.sqlite");
		if (!existsSync(file)) return;
		const deleted = await careerLibrary(dir)
			.remove("c1")
			.then(
				() => true,
				() => false,
			);
		expect(existsSync(file)).toBe(!deleted);
	},
	start: (dir: string) => careerLibrary(dir).removeLeftovers(),
};

/** What the disk does at a step: it works, one call fails or all from it on. */
const failures = {
	works: () => works,
	"fails at": (at: number) => (call: number) => call === at,
	"dies at": (at: number) => (call: number) => call >= at,
};

/** More calls than any step makes, as the test checks. */
const CALLS = 40;
const cut = fc.record({
	step: fc.constantFrom("delete", "start"),
	how: fc.constantFrom("works", "fails at", "dies at"),
	at: fc.nat(CALLS - 1),
});

it.each(Object.entries(cases))(
	"keeps every copy of a career that is still there, with %s",
	async (_, copies) => {
		await fc.assert(
			fc.property(
				fc.array(cut, { minLength: 1, maxLength: 3 }),
				async (cuts) => {
					const { dir, kept } = setUp(copies);
					const there = () => existsSync(join(dir, "c1.sqlite"));
					for (const { step, how, at } of cuts) {
						const calls = await during(failures[how](at), () =>
							steps[step](dir),
						);
						expect(calls).toBeLessThan(CALLS);
						if (there())
							expect(copiesOf(dir)).toEqual(expect.arrayContaining(kept));
					}

					// The disk works again: a start settles whatever is left.
					steps.start(dir);
					steps.start(dir);
					expect(readdirSync(dir).sort()).toEqual(
						there() ? ["backups", "c1.sqlite"] : ["backups"],
					);
					expect(readdirSync(join(dir, "backups"))).toEqual(
						there() ? ["c1"] : [],
					);
					expect(copiesOf(dir).sort()).toEqual(there() ? kept : []);
					rmSync(dir, { recursive: true });
				},
			),
			{ numRuns: 300 },
		);
	},
);
