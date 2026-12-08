import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The pipeline runs under plain node, which cannot load the extensionless
// `index.ts` of the core, so it reads the core through `pipeline.ts`, the one
// entry that lists what the pipeline needs.
test("the pipeline reaches into the core only through its pipeline entry", () => {
	const root = new URL("./", import.meta.url);
	const deep: string[] = [];
	for (const file of readdirSync(root).filter((name) => name.endsWith(".ts"))) {
		const text = readFileSync(new URL(file, root), "utf8");
		for (const [, specifier] of text.matchAll(
			/(?:from\s+|import\s*\(?\s*)["']([^"']*packages\/core\/[^"']*)["']/g,
		)) {
			if (specifier && !specifier.endsWith("packages/core/pipeline.ts")) {
				deep.push(`${file}: ${specifier}`);
			}
		}
	}
	expect(deep).toEqual([]);
});
