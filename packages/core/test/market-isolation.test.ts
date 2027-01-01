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

/** The career signs its contracts (#1613), trades (#1617, #1619), shows it (#1881), searches (#2116) and has a director (#1621). */
const SIGNERS = [
	"career/contracts.ts",
	"career/director-view.ts",
	"career/market-answers.ts",
	"career/market-appraisal.ts",
	"career/market-calendar.ts",
	"career/market-director.ts",
	"career/market-free-agents.ts",
	"career/market-leagues.test.ts",
	"career/market-lists.test.ts",
	"career/market-lists.ts",
	"career/market-negotiations.ts",
	"career/market-opening.ts",
	"career/market-opinions.ts",
	"career/market-outlook.ts",
	"career/market-overview.ts",
	"career/market-people.ts",
	"career/market-pursuit.ts",
	"career/market-quote.ts",
	"career/market-reasons.ts",
	"career/market-rounds.ts",
	"career/market-seen.ts",
	"career/market-shortlist.test.ts",
	"career/market-shortlist.ts",
	"career/market-value.ts",
	"career/recent-honours.ts",
	"career/request-personality.test.ts",
	"career/request-wishes.ts",
	"career/saved-career-real.test.ts",
	"career/search/players.test.ts",
	"career/search/report.ts",
	"career/staff-market.ts",
	"career/staff-outlook.test.ts",
	"career/staff-outlook.ts",
	"career/staff-people.ts",
	"career/staff-seen.ts",
	"career/staff-years.test.ts",
];

// V10 (plan 30 §8): the value is read on request and nothing the match or the
// season folds reads it, so adding it changes no fact, no golden and no
// `SIM_VERSION`. The contracts it gives a career are state, not facts.
test("V10: outside market, only the career's contracts and offers import it", () => {
	const importers = readdirSync(core, { recursive: true, encoding: "utf8" })
		.map((file) => file.replaceAll("\\", "/"))
		.filter(
			(file) =>
				file.endsWith(".ts") &&
				!file.includes("node_modules") &&
				!file.startsWith("market/") &&
				!file.endsWith("market-isolation.test.ts"),
		)
		.filter((file) =>
			IMPORTS_MARKET.test(readFileSync(join(core, file), "utf8")),
		);
	expect(importers.sort()).toEqual(SIGNERS);
});
