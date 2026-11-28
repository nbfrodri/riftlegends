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

// The guard itself is the Biome plugin `biome-plugins/no-native-title.grit`,
// run by `biome ci` in `pnpm verify`. These tests check that the plugin entry
// of `biome.json` still catches a native `title` where it applies, linting
// sample files in a temporary copy of those folders.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const biome = createRequire(import.meta.url).resolve(
	"@biomejs/biome/bin/biome",
);
const message = "Use the Caja Tooltip, not a native title attribute.";
const config: { plugins?: { path: string; includes: string[] }[] } = JSON.parse(
	readFileSync(join(root, "biome.json"), "utf8"),
);
const plugin = (config.plugins ?? []).find((entry) =>
	entry.path.endsWith("no-native-title.grit"),
);
const sandbox = mkdtempSync(join(tmpdir(), "rift-native-title-"));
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

test.each([
	"apps/desktop/src/renderer/sample.tsx",
	"packages/ui-kit/components/sample.tsx",
])("a native title in %s fails the lint", (path) => {
	const output = lint(
		path,
		'export const Sample = () => <span title="Gold">1</span>;\n',
	);
	expect(output).toContain(message);
});

test("a component's own title prop is allowed", () => {
	const output = lint(
		"apps/desktop/src/renderer/heading.tsx",
		[
			"const Card = (props: { title: string }) => <h2>{props.title}</h2>;",
			'export const Sample = () => <Card title="Gold" />;',
			"",
		].join("\n"),
	);
	expect(output).toContain("Checked 1 file");
	expect(output).not.toContain(message);
});
