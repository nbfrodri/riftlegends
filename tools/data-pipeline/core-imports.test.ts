import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The pipeline runs under plain node, which cannot load the extensionless
// `index.ts` of the core, so it reads the core through `pipeline.ts`; the checks that
// only run in Vitest use `pipeline-checks.ts`.
test("the pipeline reaches into the core only through its two pipeline entries", () => {
	const root = new URL("./", import.meta.url);
	const deep: string[] = [];
	for (const file of readdirSync(root, {
		recursive: true,
		encoding: "utf8",
	}).filter((name) => name.endsWith(".ts"))) {
		const text = readFileSync(new URL(file, root), "utf8");
		for (const [, specifier] of text.matchAll(
			/(?:from\s+|import\s*\(?\s*)["']([^"']*packages\/core\/[^"']*)["']/g,
		)) {
			if (!/packages\/core\/pipeline(-checks)?\.ts$/.test(specifier ?? "")) {
				deep.push(`${file}: ${specifier}`);
			}
		}
	}
	expect(deep).toEqual([]);
});
