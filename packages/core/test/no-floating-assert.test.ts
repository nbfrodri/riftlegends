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

// Since fast-check 5, `fc.assert` returns a promise: one that nobody awaits or
// returns lets a failing property pass. The guard is the Biome plugin
// `biome-plugins/no-floating-assert.grit`; these tests lint sample files with
// its entry in `biome.json`, in a temporary folder.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const biome = createRequire(import.meta.url).resolve(
	"@biomejs/biome/bin/biome",
);
const message = "Await or return fc.assert: a dropped promise passes the test.";
const config: { plugins?: { path: string; includes: string[] }[] } = JSON.parse(
	readFileSync(join(root, "biome.json"), "utf8"),
);
const plugin = (config.plugins ?? []).find((entry) =>
	entry.path.endsWith("no-floating-assert.grit"),
);
const sandbox = mkdtempSync(join(tmpdir(), "rift-floating-assert-"));
writeFileSync(
	join(sandbox, "biome.json"),
	JSON.stringify({
		vcs: { enabled: false },
		plugins: plugin && [{ ...plugin, path: join(root, plugin.path) }],
	}),
);
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

function lint(path: string, body: string) {
	mkdirSync(dirname(join(sandbox, path)), { recursive: true });
	writeFileSync(
		join(sandbox, path),
		`import * as fc from "fast-check";\n${body}\n`,
	);
	const run = spawnSync(process.execPath, [biome, "lint", path], {
		cwd: sandbox,
		encoding: "utf8",
	});
	return `${run.stdout}${run.stderr}`;
}

const property = "fc.property(fc.nat(), () => true)";

test.each([
	[
		"packages/core/sample.test.ts",
		`test("a", () => { fc.assert(${property}); });`,
	],
	[
		"packages/core/options.test.ts",
		`test("a", async () => { fc.assert(${property}, { numRuns: 5 }); });`,
	],
	[
		"apps/desktop/test/loop.test.tsx",
		`for (const a of [1]) fc.assert(${property});`,
	],
	[
		"tools/data-pipeline/sample.fixtures.ts",
		`export function holds() { fc.assert(${property}); }`,
	],
])("a dropped fc.assert in %s fails the lint", (path, body) => {
	expect(lint(path, body)).toContain(message);
});

test.each([
	[
		"awaited.test.ts",
		`test("a", async () => { await fc.assert(${property}); });`,
	],
	["returned.ts", `export function holds() { return fc.assert(${property}); }`],
	["arrow.test.ts", `test("a", () => fc.assert(${property}));`],
])("%s passes", (path, body) => {
	const output = lint(path, body);
	expect(output).toContain("Checked 1 file");
	expect(output).not.toContain(message);
});
