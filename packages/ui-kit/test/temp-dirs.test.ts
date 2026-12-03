import { globSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// Tests remove the temporary directories they create (#776): every source
// that calls `mkdtemp` also calls `rm` or `rmSync`.
const root = fileURLToPath(new URL("../../../", import.meta.url));

test("every source that creates a temporary directory removes it", () => {
	const files = globSync(["{apps,packages,tools,scripts}/**/*.{ts,tsx,mjs}"], {
		cwd: root,
		exclude: ["**/node_modules/**", "**/dist/**", "**/out/**"],
		withFileTypes: true,
	})
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));
	expect(files.length).toBeGreaterThan(0);
	const leaking = files.filter((path) => {
		const source = readFileSync(path, "utf8");
		return /\bmkdtemp(Sync)?\(/.test(source) && !/\brm(Sync)?\(/.test(source);
	});
	expect(leaking.map((path) => relative(root, path))).toEqual([]);
});
