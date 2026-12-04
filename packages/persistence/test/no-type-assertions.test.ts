import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";

// #972: what comes from disk or from the IPC is checked with Zod, never cast.
// The guard is the Biome plugin `biome-plugins/no-type-assertion.grit`, run by
// `biome ci` in `pnpm verify`. These tests check that its entry in
// `biome.json` still catches a type assertion where it applies, linting
// sample files in a temporary copy of those folders.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const biome = createRequire(import.meta.url).resolve(
	"@biomejs/biome/bin/biome",
);
const message = "Check what is read with Zod instead of a type assertion.";
const config: { plugins?: { path: string; includes: string[] }[] } = JSON.parse(
	readFileSync(join(root, "biome.json"), "utf8"),
);
const plugin = (config.plugins ?? []).find((entry) =>
	entry.path.endsWith("no-type-assertion.grit"),
);
const sandbox = mkdtempSync(join(tmpdir(), "rift-type-assertion-"));
writeFileSync(
	join(sandbox, "biome.json"),
	JSON.stringify({
		vcs: { enabled: false },
		plugins: plugin && [{ ...plugin, path: join(root, plugin.path) }],
	}),
);
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

function lint(path: string, source: string) {
	mkdirSync(dirname(join(sandbox, path)), { recursive: true });
	writeFileSync(join(sandbox, path), source);
	const run = spawnSync(process.execPath, [biome, "lint", path], {
		cwd: sandbox,
		encoding: "utf8",
	});
	return `${run.stdout}${run.stderr}`;
}

const cast = [
	"type Career = { id: string };",
	"export const read = (json: string) => JSON.parse(json) as Career;",
	"",
].join("\n");

test.each([
	"packages/persistence/sample.ts",
	"apps/desktop/src/core-host/sample.ts",
])("an `as Career` in %s fails the lint", (path) => {
	expect(lint(path, cast)).toContain(message);
});

test("a type whose name starts with const fails the lint", () => {
	const output = lint(
		"packages/persistence/constants.ts",
		"type constants = { id: string };\nexport const read = (json: string) => JSON.parse(json) as constants;\n",
	);
	expect(output).toContain(message);
});

test("an angle-bracket assertion fails the lint too", () => {
	const output = lint(
		"packages/persistence/angle.ts",
		"export const read = (json: string) => <{ id: string }>JSON.parse(json);\n",
	);
	expect(output).toContain(message);
});

test("`as const` is allowed", () => {
	const output = lint(
		"packages/persistence/constant.ts",
		'export const kinds = ["a", "b"] as const;\n',
	);
	expect(output).toContain("Checked 1 file");
	expect(output).not.toContain(message);
});

test.each([
	"packages/persistence/test/sample.test.ts",
	"apps/desktop/src/core-host/sample.test.ts",
	"apps/desktop/src/core-host/sample.fixtures.ts",
	"apps/desktop/src/main/sample.ts",
])("%s is outside the rule", (path) => {
	const output = lint(path, cast);
	expect(output).toContain("Checked 1 file");
	expect(output).not.toContain(message);
});
