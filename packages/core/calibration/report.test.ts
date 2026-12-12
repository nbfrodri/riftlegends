import { describe, expect, it } from "vitest";
import type { Report, Tally } from "./metric";
import { formatReport } from "./report";

const tally = (turns: number, top1: number, top3: number): Tally => ({
	turns,
	top1,
	top3,
});

const report = (over: Partial<Report> = {}): Report => ({
	overall: tally(3, 1, 2),
	phases: {
		bans1: tally(0, 0, 0),
		picks1: tally(20, 1, 19),
		bans2: tally(7, 7, 7),
		picks2: tally(10_000, 1, 9_999),
	},
	leagues: {},
	personalities: {},
	...over,
});

describe("formatReport", () => {
	it("titles a Markdown table with its header and one row per phase after the total", () => {
		expect(formatReport("Draft IA", report()).split("\n")).toEqual([
			"### Draft IA",
			"| Grupo | Turnos | Top 1 | Top 3 |",
			"| --- | --- | --- | --- |",
			"| total | 3 | 33.33% | 66.66% |",
			"| bans1 | 0 | - | - |",
			"| picks1 | 20 | 5.00% | 95.00% |",
			"| bans2 | 7 | 100.00% | 100.00% |",
			"| picks2 | 10000 | 0.01% | 99.99% |",
		]);
	});

	it("truncates percentages to two decimals instead of rounding", () => {
		// 2/3 is 66.666…%: shown as 66.66%, never 66.67%.
		const row = formatReport("t", report()).split("\n")[3];
		expect(row).toBe("| total | 3 | 33.33% | 66.66% |");
		const tenths = formatReport("t", report({ overall: tally(8, 1, 3) })).split(
			"\n",
		)[3];
		expect(tenths).toBe("| total | 8 | 12.50% | 37.50% |");
	});

	it("lists leagues and then personalities, each sorted by name", () => {
		const lines = formatReport(
			"t",
			report({
				leagues: { LPL: tally(4, 1, 2), LCK: tally(2, 2, 2) },
				personalities: {
					meta: tally(1, 0, 1),
					balanced: tally(5, 5, 5),
				},
			}),
		)
			.split("\n")
			.slice(8);
		expect(lines).toEqual([
			"| LCK | 2 | 100.00% | 100.00% |",
			"| LPL | 4 | 25.00% | 50.00% |",
			"| balanced | 5 | 100.00% | 100.00% |",
			"| meta | 1 | 0.00% | 100.00% |",
		]);
	});
});
