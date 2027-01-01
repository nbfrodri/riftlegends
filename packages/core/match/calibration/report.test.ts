import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import { bandRows } from "./bands";
import { formatPaceReport } from "./report";
import { sample } from "./scenarios";
import { varietyBandRows } from "./variety-bands";

// The report of `pnpm calibrate:match` (plan 38, #1114). Small samples: the
// same seeds give the same report, and playing games for it changes nothing.
const small = lazy(() => sample(6, 0, "control"));

describe("varietyBandRows", () => {
	it("K65 uses the same kills as K72 across event kinds", () => {
		const games = small().map((g) => ({
			...g,
			variety: { ...g.variety, gankKills: 0, proGankKills: 2 },
		}));
		expect(
			varietyBandRows("real", games).find((r) => r.band.startsWith("K65"))
				?.holds,
		).toBe(true);
	});
});

describe("bandRows", () => {
	it("measures the bands of plan 38 §4, each with a finite value", () => {
		const rows = bandRows(small());
		const bands = new Set(rows.map((row) => row.band.split(" ")[0]));
		for (const band of ["K2", "K6", "K11", "K16", "K19", "K20", "K21", "K35"])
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

	it("names its bands for every role (#1373)", () => {
		const text = formatPaceReport("real", small());
		const rows = verdicts(text);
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
		for (const name of ["K11 dragons", "K11 towers", "K35 first", "K35 games"])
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

	it("K66 · counts plates before 15:00 and per game, as the tests do (#1397)", () => {
		const games = small().map((g) => ({
			...g,
			variety: { ...g.variety, plates: [1, 1, 1, 10, 0, 0, 0, 0] },
		}));
		const rows = verdicts(formatPaceReport("real", games));
		const measured = (name: string) =>
			rows.find((line) => line.startsWith(`| ${name}`))?.split(" | ")[1];
		expect(measured("K66 plates before 15:00 per game, mean")).toBe("3.00");
		expect(measured("K66 plates per game, mean")).toBe("13.00");
		expect(measured("K66 plates per game, P10")).toBe("13.00");
		expect(measured("K66 plates per game, P90")).toBe("13.00");
	});

	it("judges K35 in seconds, as the tests do", () => {
		// 221 s is the pro P10 of the first dragon (341 s) less 2 minutes: in
		// minutes the gap comes out a hair over 2.
		const games = small().map((g) => ({
			...g,
			objectives: { ...g.objectives, firstDragon: 221 },
		}));
		expect(
			verdicts(formatPaceReport("real", games)).find((line) =>
				line.startsWith("| K35 first dragon P10"),
			),
		).toMatch(/\| yes \|$/);
	});

	it("K20 · needs 500 fights a margin and a conversion that grows with it", () => {
		const fight = small().flatMap((g) => g.fights)[0];
		if (!fight) throw new Error("no fight in the sample");
		const fights = (counts: readonly number[], rates: readonly number[]) =>
			counts.flatMap((count, i) =>
				Array.from({ length: count }, (_, n) => ({
					...fight,
					margin: (i + 1) as 1 | 2 | 3,
					converted: n < (count * (rates[i] ?? 0)) / 100,
				})),
			);
		const row = (counts: readonly number[], rates: readonly number[]) => {
			const games = small().map((g, i) => ({
				...g,
				fights: i === 0 ? fights(counts, rates) : [],
			}));
			return verdicts(formatPaceReport("control", games)).find((line) =>
				line.startsWith("| K20 fights by margin"),
			);
		};
		expect(row([600, 600, 600], [30, 50, 80])).toBe(
			"| K20 fights by margin and their conversion | 600 / 600 / 600 fights, 30.0 / 50.0 / 80.0 % | over 500 fights each, conversion growing with the margin | yes |",
		);
		expect(row([600, 600, 600], [50, 30, 80])).toMatch(/\| NO \|$/);
		expect(row([600, 500, 600], [30, 50, 80])).toMatch(/\| NO \|$/);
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
			"K4 comebacks",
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

	it("counts the comebacks for K4 across blocks, with no verdict of its own", () => {
		const games = small().map((g, i) => ({
			...g,
			goldAt20: { blue: 10_000, red: i < 5 ? 13_000 : 12_999 },
			winner: i < 2 ? ("blue" as const) : ("red" as const),
		}));
		const text = formatPaceReport("control", games);
		expect(text).toContain(
			"### K4 comebacks from 3,000 down at 20 min (counts)\n\n| Games | Comebacks |\n| --- | --- |\n| 5 | 2 |",
		);
		expect(verdicts(text).some((l) => l.startsWith("| K4 "))).toBe(false);
	});

	it("is the same text for the same seeds", () => {
		expect(formatPaceReport("control", small())).toBe(
			formatPaceReport("control", sample(6, 0, "control")),
		);
	});
});
