import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const core = join(import.meta.dirname, "..");

/** A static or dynamic import of a module under `market/`. */
const IMPORTS_MARKET = /(?:from\s+|import\s*\(\s*)["'](?:\.{1,2}\/)+market\//;

test("the pattern sees static and dynamic imports of market", () => {
	for (const source of [
		'import { playerMarketValue } from "../market/value";',
		"export * from './market/value';",
		'const value = await import("../market/value");',
		"import( '../../market/staff-value')",
	]) {
		expect(IMPORTS_MARKET.test(source)).toBe(true);
	}
	expect(IMPORTS_MARKET.test('import { x } from "../marketing/x";')).toBe(
		false,
	);
});

// V10 (plan 30 §8): the value is read on request and nothing the match, the
// season or the career folds reads it, so adding it changes no fact, no
// golden and no `SIM_VERSION`.
test("V10: no core module outside market imports it", () => {
	const importers = readdirSync(core, { recursive: true, encoding: "utf8" })
		.filter(
			(file) =>
				file.endsWith(".ts") &&
				!file.includes("node_modules") &&
				!file.replaceAll("\\", "/").startsWith("market/") &&
				!file.endsWith("market-isolation.test.ts"),
		)
		.filter((file) =>
			IMPORTS_MARKET.test(readFileSync(join(core, file), "utf8")),
		);
	expect(importers).toEqual([]);
});
