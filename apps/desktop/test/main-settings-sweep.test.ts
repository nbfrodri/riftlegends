import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// #1366: main sweeps the settings temporaries before it opens its window.
// A temporary it cannot delete (another program holds it, no permission)
// must never stop the start: main would be left without a window.

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rift-settings-sweep-"));
	vi.resetModules();
});
afterEach(() => {
	vi.doUnmock("node:fs");
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

const failing = (code: string) =>
	Object.assign(new Error(`${code}: refused`), { code });

/** `removeTemporaries` with `node:fs` failing as `refuse` says. */
const sweepWith = async (refuse: {
	rm?: (path: string) => boolean;
	readdir?: boolean;
	code: string;
}) => {
	const real = await vi.importActual<typeof import("node:fs")>("node:fs");
	vi.doMock("node:fs", () => ({
		...real,
		rmSync: (...args: Parameters<typeof real.rmSync>) => {
			if (refuse.rm?.(String(args[0]))) throw failing(refuse.code);
			return real.rmSync(...args);
		},
		readdirSync: ((...args: Parameters<typeof real.readdirSync>) => {
			if (refuse.readdir) throw failing(refuse.code);
			return real.readdirSync(...args);
		}) as typeof real.readdirSync,
	}));
	vi.spyOn(console, "error").mockImplementation(() => {});
	return (await import("@rift-legends/persistence/atomic")).removeTemporaries;
};

test.each(["EACCES", "EBUSY"])(
	"main removes the temporaries it can, and starts, when one is refused (%s)",
	async (code) => {
		const held = ".settings.json.0123456789abcdef.tmp";
		const other = ".settings.json.fedcba9876543210.tmp";
		for (const name of [held, other, "settings.json"])
			writeFileSync(join(dir, name), "x");
		const removeTemporaries = await sweepWith({
			code,
			rm: (path) => path.endsWith(held),
		});
		expect(() => removeTemporaries(join(dir, "settings.json"))).not.toThrow();
		expect(readdirSync(dir).sort()).toEqual([held, "settings.json"]);
		expect(console.error).toHaveBeenCalled();
	},
);

test("main starts when it cannot read its folder", async () => {
	const removeTemporaries = await sweepWith({ code: "EACCES", readdir: true });
	expect(() => removeTemporaries(join(dir, "settings.json"))).not.toThrow();
});
