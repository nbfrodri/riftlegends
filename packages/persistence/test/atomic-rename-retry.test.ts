import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tempDir } from "./toy";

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
});
