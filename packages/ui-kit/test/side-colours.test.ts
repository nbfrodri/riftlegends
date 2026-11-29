import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// Plan 32, A3: the colour-blind palette swaps `--color-side-red`, so every side
// colour must come from the two side tokens, and the side tokens must only
// mark a side of the map (decision log, 23-11): an error or a bad value in
// side red would turn orange with the palette on.
const root = fileURLToPath(new URL("../../../", import.meta.url));

const sources = () =>
	globSync(
		["apps/desktop/src/**/*.{ts,tsx,css}", "packages/ui-kit/**/*.{ts,tsx,css}"],
		{
			cwd: root,
			exclude: [
				"**/node_modules/**",
				"**/dist/**",
				"**/test/**",
				"packages/ui-kit/tokens.css",
			],
		},
	).map((path) => ({ path, source: readFileSync(join(root, path), "utf8") }));

// Both palettes, as hex or as RGB channels.
const fixedSide =
	/#(?:88d6ff|ff9eab|ffb35c)\b|0x(?:88d6ff|ff9eab|ffb35c)\b|\b136[\s,]+214[\s,]+255\b|\b255[\s,]+158[\s,]+171\b|\b255[\s,]+179[\s,]+92\b/i;

test("no file paints a side with a fixed colour", () => {
	const sourceFiles = sources();
	expect(sourceFiles.length).toBeGreaterThan(0);
	expect(
		sourceFiles
			.filter(({ source }) => fixedSide.test(source))
			.map(({ path }) => path),
	).toEqual([]);
});

test("side red only marks a side: a file that uses it also paints blue", () => {
	expect(
		sources()
			.filter(
				({ source }) =>
					/side-red/.test(source) && !/side-blue|side-\$\{/.test(source),
			)
			.map(({ path }) => path),
	).toEqual([]);
});
