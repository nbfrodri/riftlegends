import { ROLES } from "@rift-legends/contracts";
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
	// Every band the pool tests of `calibration.test.ts` check has its row,
	// so the three-block diff shows each verdict (#1373).
	const verdicts = (text: string) =>
		text.split("\n").filter((line) => /\| (yes|NO) \|$/.test(line));

	it("has a verdict row for every band of the pool tests (#1373)", () => {
		const rows = verdicts(formatPaceReport("real", small()));
		for (const id of [
			2, 3, 4, 5, 6, 7, 8, 11, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
			35, 39, 40, 41, 42, 43, 47, 62, 63, 64, 65, 66, 67,
		])
			expect(
				rows.some((line) => line.startsWith(`| K${id} `)),
				`K${id}`,
			).toBe(true);
		for (const role of ROLES)
			for (const name of [
				`K6 ${role} death share`,
				`K7 ${role} gold share`,
				`K7 ${role} damage share mean`,
				`K8 ${role} mean rating`,
				`K17 ${role} vision`,
				`K47 ${role} damage per minute`,
			])
				expect(
					rows.some((line) => line.startsWith(`| ${name}`)),
					name,
				).toBe(true);
		for (const line of rows) expect(line).not.toMatch(/NaN|undefined|Infinity/);
	});

	it("leaves K39, K40, K47, K65 and K66 to the pools the tests judge them on", () => {
		const rows = verdicts(formatPaceReport("control", small()));
		for (const name of ["K11 dragons", "K35 first"])
			expect(
				rows.some((line) => line.startsWith(`| ${name}`)),
				name,
			).toBe(false);
		for (const id of [39, 40, 47, 65, 66])
			expect(
				rows.some((line) => line.startsWith(`| K${id} `)),
				`K${id}`,
			).toBe(false);
		expect(rows.some((line) => line.startsWith("| K8 "))).toBe(true);
	});

	it("prints NO when the role rating spread crosses five points", () => {
		for (const [spread, verdict] of [
			[5, "yes"],
			[5.08, "NO"],
		] as const) {
			const games = structuredClone(small());
			for (const game of games)
				for (const team of game.teams)
					for (const role of ROLES)
						team.line[role] = {
							...team.line[role],
							rating: role === "top" ? 56 + spread : 56,
						};
			expect(formatPaceReport("real", games)).toContain(
				`| K8 role rating spread | ${spread.toFixed(2)} | at most 5 | ${verdict} |`,
			);
		}
	});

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
