import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { careerFolder, client } from "./career.fixtures";

// #1366: the start sweeps what a killed process left. A leftover it cannot
// delete (a file another program holds, no permission) must not stop the
// core: main would restart it in a loop.

/** The leftovers whose removal fails, and with which error. */
const refused = { code: "", paths: [] as string[] };

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const refuse = (path: unknown) => {
		if (refused.paths.some((part) => String(path).includes(part)))
			throw Object.assign(new Error(`${refused.code}: ${String(path)}`), {
				code: refused.code,
			});
	};
	return {
		...real,
		rmSync: (...args: Parameters<typeof real.rmSync>) => {
			refuse(args[0]);
			return real.rmSync(...args);
		},
		readdirSync: ((...args: Parameters<typeof real.readdirSync>) => {
			if (refused.paths.includes("readdir")) refuse(args[0]);
			return real.readdirSync(...args);
		}) as typeof real.readdirSync,
	};
});

const hosts = careerFolder();

afterEach(() => {
	refused.paths = [];
	vi.restoreAllMocks();
});

describe("a start whose sweep cannot delete something (#1366)", () => {
	it.each(["EACCES", "EBUSY"])(
		"still starts the core and logs what stays (%s)",
		(code) => {
			const log = vi.spyOn(console, "error").mockImplementation(() => {});
			const folder = hosts.folder();
			const backups = join(folder, "backups");
			mkdirSync(join(backups, ".deleting-gone"), { recursive: true });
			mkdirSync(join(backups, "c1"), { recursive: true });
			writeFileSync(join(folder, ".c1.sqlite.0123456789abcdef.tmp"), "x");
			writeFileSync(join(folder, "gone.sqlite"), "x");
			writeFileSync(
				join(backups, "c1", ".month-2026-02.sqlite.0123456789abcdef.tmp"),
				"x",
			);
			refused.code = code;
			refused.paths = [".tmp", ".deleting-", "gone.sqlite"];

			const core = hosts.host();
			expect(client(core).sessionId).toBeGreaterThan(0);
			expect(log).toHaveBeenCalled();
		},
	);

	it("still starts the core when it cannot read a folder", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const folder = hosts.folder();
		mkdirSync(join(folder, "backups"), { recursive: true });
		refused.code = "EACCES";
		refused.paths = ["readdir", "backups"];
		const core = hosts.host();
		expect(client(core).sessionId).toBeGreaterThan(0);
	});
});
