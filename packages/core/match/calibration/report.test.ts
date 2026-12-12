import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import { bandRows } from "./bands";
import { formatPaceReport } from "./report";
import { sample } from "./scenarios";

// The report of `pnpm calibrate:match` (plan 38, #1114). Small samples: the
// same seeds give the same report, and playing games for it changes nothing.
const small = lazy(() => sample(6, 0, "control"));

describe("bandRows", () => {
	it("measures the bands of plan 38 §4, each with a finite value", () => {
		const rows = bandRows(small());
		const bands = new Set(rows.map((row) => row.band.split(" ")[0]));
		for (const band of [
			"K2",
			"K4",
			"K6",
			"K11",
			"K16",
			"K19",
			"K20",
			"K21",
			"K35",
		])
			expect(bands, band).toContain(band);
		for (const row of rows) {
			expect(row.measured, row.band).not.toMatch(/NaN|undefined|Infinity/);
			expect(typeof row.holds, row.band).toBe("boolean");
		}
	});

	it("K2 · holds only inside its limits", () => {
		const games = small().map((g) => ({ ...g, minutes: 31 }));
		const k2 = bandRows(games).filter((row) => row.band.startsWith("K2 "));
		expect(k2.every((row) => row.holds)).toBe(true);
		const slow = bandRows(games.map((g) => ({ ...g, minutes: 50 })));
		expect(
			slow.filter((row) => row.band.startsWith("K2 ")).some((r) => !r.holds),
		).toBe(true);
	});
});

describe("formatPaceReport", () => {
	it("prints the bands and the pace against the pro for a pool", () => {
		const text = formatPaceReport("control", small());
		for (const part of [
			"control",
			"K11",
			"K20",
			"Towers per 5 min",
			"Inhibitors per 5 min",
			"First tower",
			"First inhibitor",
			"Winner's first inhibitor to the end",
			"Towers of the winner",
			"Nexus towers",
			"K20 margin 2 by span",
			"Gold per team",
		])
			expect(text, part).toContain(part);
	});

	it("counts the pentakills by role for K18 across blocks (#1378)", () => {
		const streak = (role: string, count: number) => ({ role, count });
		const games = small().map((g, i) => ({
			...g,
			streaks: [
				streak(i < 3 ? "bot" : "support", 5),
				streak("mid", 4),
				...(i === 0 ? [streak("top", 5)] : []),
			],
		})) as Parameters<typeof formatPaceReport>[1];
		const text = formatPaceReport("control", games);
		expect(text).toContain(
			"### K18 pentakills by role (counts)\n\n| Pentakills | By the ADC | By the support |\n| --- | --- | --- |\n| 7 | 3 | 3 |",
		);
	});

	it("is the same text for the same seeds", () => {
		expect(formatPaceReport("control", small())).toBe(
			formatPaceReport("control", sample(6, 0, "control")),
		);
	});
});
