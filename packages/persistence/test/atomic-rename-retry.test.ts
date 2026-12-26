import { copyFileSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { careerLibrary } from "../index";
import { firstCareer, label, tempDir } from "./toy";

// Windows refuses a rename onto a file another write is replacing at that
// moment (EPERM, EACCES or EBUSY). It clears up in milliseconds, so the
// rename is retried instead of failing the write (main CI on Windows, #979).
const busy = (code: string) =>
	Object.assign(new Error(`${code}: rename`), { code });

describe("writing a file atomically while Windows holds the target", () => {
	const root = tempDir();
	// `./toy` already loaded `../atomic` with the real fs: each test loads its own.
	beforeEach(() => vi.resetModules());
	afterEach(() => {
		vi.restoreAllMocks();
		vi.doUnmock("node:fs");
		vi.doUnmock("node:fs/promises");
		vi.resetModules();
	});

	it("retries an async rename that Windows briefly refuses", async () => {
		const real =
			await vi.importActual<typeof import("node:fs/promises")>(
				"node:fs/promises",
			);
		let refusals = 2;
		vi.doMock("node:fs/promises", () => ({
			...real,
			rename: async (from: string, to: string) => {
				if (refusals-- > 0) throw busy("EPERM");
				return real.rename(from, to);
			},
		}));
		const { writeAtomic } = await import("../atomic");
		const target = join(root(), "career.rlcareer");
		await writeAtomic(target, async (path) => {
			(await import("node:fs")).writeFileSync(path, "saved");
		});
		expect(readFileSync(target, "utf8")).toBe("saved");
	});

	it("retries a sync rename that Windows briefly refuses", async () => {
		const real = await vi.importActual<typeof import("node:fs")>("node:fs");
		let refusals = 2;
		vi.doMock("node:fs", () => ({
			...real,
			renameSync: (from: string, to: string) => {
				if (refusals-- > 0) throw busy("EBUSY");
				return real.renameSync(from, to);
			},
		}));
		const { writeAtomic } = await import("../atomic");
		const target = join(root(), "settings.json");
		writeAtomic(target, (path) => real.writeFileSync(path, "{}"));
		expect(readFileSync(target, "utf8")).toBe("{}");
	});

	it("still fails on other errors, without leaving its temporary file", async () => {
		const real =
			await vi.importActual<typeof import("node:fs/promises")>(
				"node:fs/promises",
			);
		vi.doMock("node:fs/promises", () => ({
			...real,
			rename: async () => {
				throw busy("ENOSPC");
			},
		}));
		const { writeAtomic } = await import("../atomic");
		const dir = root();
		await expect(
			writeAtomic(join(dir, "x.json"), async () => {}),
		).rejects.toThrow("ENOSPC");
		expect((await import("node:fs")).readdirSync(dir)).toEqual([]);
	});

	/** A career file of the previous format, outside the careers folder. */
	const from = () => {
		const dir = root();
		const path = join(dir, "c1.rlcareer");
		const { career } = firstCareer();
		careerLibrary(join(dir, "made"))
			.create("c1", { ...career, label })
			.close();
		copyFileSync(join(dir, "made", "c1.sqlite"), path);
		return path;
	};

	/**
	 * A library whose import rename Windows refuses `refusals` times. The
	 * pauses between tries are waited without a timer, so none is real here:
	 * `waits` has their lengths.
	 */
	const refusingImport = async (refusals: number) => {
		const real = await vi.importActual<typeof import("node:fs")>("node:fs");
		vi.doMock("node:fs", () => ({
			...real,
			renameSync: (from: string, to: string) => {
				if (to.endsWith("n1.sqlite") && refusals-- > 0) throw busy("EBUSY");
				return real.renameSync(from, to);
			},
		}));
		const waits: number[] = [];
		vi.spyOn(Atomics, "wait").mockImplementation((_a, _i, _v, ms) => {
			waits.push(Number(ms));
			return "timed-out";
		});
		const { careerLibrary: library } = await import("../library");
		return { careers: library(join(root(), "careers")), waits };
	};

	// #1365: importing renamed its copy on its own, without the retries; an
	// antivirus that held the copy for a moment failed the import.
	it("import retries a rename that Windows briefly refuses", async () => {
		const dir = root();
		const { careers, waits } = await refusingImport(2);

		await careers.import("n1", from());

		expect(readdirSync(join(dir, "careers"))).toEqual(["n1.sqlite"]);
		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "n1", status: "ok" }),
		]);
		expect(waits).toEqual([10, 20]);
	});

	it("gives up on an import Windows keeps refusing, and leaves no copy", async () => {
		const { careers, waits } = await refusingImport(Number.POSITIVE_INFINITY);
		await expect(careers.import("n1", from())).rejects.toThrow("EBUSY");
		expect(waits).toHaveLength(9);
		expect(readdirSync(join(root(), "careers"))).toEqual([]);
	});
});
