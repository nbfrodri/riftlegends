import type { Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { exhibitionSeason, seasonBody } from "../competition/exhibition";
import { LEAGUE_RULES } from "../content/league-rules";
import { packagedMatchContent } from "../content/match";
import {
	marketPermission,
	pendingOfferAtDayEnd,
	windowsForLeague,
} from "./windows";

function rulesFor(id: string) {
	const row = LEAGUE_RULES.find(({ league }) => league === id);
	if (!row) throw new Error(id);
	return row;
}

const fictional = exhibitionSeason({ content: "fictional" }).competitions[0];
if (!fictional) throw new Error("Missing fictional league");
const rules = rulesFor(fictional.id);
const season = {
	year: 2027,
	previousFinalDay: 300,
	league: fictional,
	rosterLockDays: rules.rosterLockDays,
};

describe("W1: transfer dates from league formats", () => {
	it("matches the six packaged formats in plan 17 (November 2026 to summer 2027)", () => {
		// The real formats alone: they do not depend on the teams, and loading the
		// real content only to read them took most of the test (#1950).
		const leagues = seasonBody("real", {
			match: packagedMatchContent,
		}).competitions.filter((c) => c.kind === "league");
		const dates = leagues.map((league) => {
			const { rosterLockDays } = rulesFor(league.id);
			const windows = windowsForLeague({ ...season, league, rosterLockDays });
			return [league.id, windows.map((w) => [w.openDay, w.closeDay])];
		});
		expect(Object.fromEntries(dates)).toEqual({
			LCK: [
				[-45, 4],
				[63, 81],
				[168, 200],
			],
			LPL: [
				[-45, 4],
				[70, 88],
				[168, 193],
			],
			LEC: [
				[-45, 11],
				[63, 81],
				[161, 200],
			],
			LCS: [
				[-45, 18],
				[63, 88],
				[168, 200],
			],
			CBLOL: [
				[-45, 11],
				[63, 81],
				[161, 200],
			],
			LCP: [
				[-45, 11],
				[63, 88],
				[161, 200],
			],
		});
	});

	it.each([
		[2025, 300, -43], // Tuesday November 19, 2024
		[2025, 330, -35], // late final in a leap year
		[2026, 300, -44], // Tuesday November 18, 2025
		[2027, 320, -44], // final on the third Tuesday
		[2027, 364, 0],
	])(
		"opens season %i after final day %i, with no gaps inside an unnamed split",
		(year, previousFinalDay, openDay) => {
			expect(windowsForLeague({ ...season, year, previousFinalDay })).toEqual([
				{ league: rules.league, kind: "offseason", openDay, closeDay: 4 },
			]);
		},
	);

	it("closes the offseason before the earliest stage, whatever its split label or order", () => {
		const stage = fictional.stages[0];
		if (!stage) throw new Error("Missing stage");
		const window = { ...stage.window, weeks: 3 };
		const winter = {
			...stage,
			id: "a",
			name: { stage: "a", split: "winter" as const },
			window: { ...window, startWeek: 4 },
			parallelGroup: "groups",
		};
		const { name: _, ...unnamed } = stage;
		const earlier = {
			...unnamed,
			id: "b",
			window: { ...window, startWeek: 3 },
			parallelGroup: "groups",
		};
		for (const stages of [
			[winter, earlier],
			[earlier, winter],
		])
			expect(
				windowsForLeague({
					...season,
					league: { ...fictional, stages },
					rosterLockDays: 3,
				}).map(({ kind, closeDay }) => [kind, closeDay]),
			).toEqual([["offseason", 18]]);
	});

	it("reads the splits by date, whatever the order of their parallel stages", () => {
		const stage = fictional.stages[0];
		if (!stage) throw new Error("Missing stage");
		const phase = (
			split: "winter" | "spring" | "summer",
			startWeek: number,
		) => ({
			...stage,
			id: split,
			name: { stage: split, split },
			window: { ...stage.window, startWeek, weeks: 3 },
			parallelGroup: split === "winter" ? "winter" : "rest",
		});
		const winter = phase("winter", 1);
		const summer = phase("summer", 8);
		const spring = phase("spring", 10);
		for (const stages of [
			[winter, spring, summer],
			[winter, summer, spring],
		])
			expect(
				windowsForLeague({
					...season,
					league: { ...fictional, stages },
					rosterLockDays: 3,
				}).map(({ openDay, closeDay }) => [openDay, closeDay]),
			).toEqual([
				[-45, 4],
				[28, 53],
			]);
	});

	it("uses the full span of parallel stages and skips gaps no longer than the lock", async () => {
		const stage = fictional.stages[0];
		if (!stage) throw new Error("Missing stage");
		const phase = (
			id: string,
			split: "winter" | "spring",
			startWeek: number,
			weeks: number,
		) => ({
			...stage,
			id,
			name: { stage: id, split },
			window: { ...stage.window, startWeek, weeks },
			...(split === "winter" && { parallelGroup: "groups" }),
		});
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 6 }),
				fc.integer({ min: 0, max: 14 }),
				(gapWeeks, rosterLockDays) => {
					const league: Competition = {
						...fictional,
						stages: [
							phase("a", "winter", 4, 4),
							phase("b", "winter", 3, 2),
							phase("c", "spring", 8 + gapWeeks, 3),
						],
					};
					const windows = windowsForLeague({
						...season,
						league,
						rosterLockDays,
					});
					expect(windows[0]?.closeDay).toBe(21 - rosterLockDays);
					expect(windows.slice(1)).toEqual(
						gapWeeks * 7 <= rosterLockDays
							? []
							: [
									{
										league: league.id,
										kind: "between-splits",
										openDay: 56,
										closeDay: 56 + gapWeeks * 7 - rosterLockDays,
									},
								],
					);
				},
			),
			// Contiguous splits, a gap exactly as long as the lock and one day more.
			{
				examples: [
					[0, 3],
					[1, 7],
					[1, 6],
					[1, 0],
				],
			},
		);
	});
});

const changes = ["sign", "transfer", "buyout", "release"] as const;
const closed = { ok: false, code: "window-closed" };
const allowed = { ok: true };
const window = {
	league: rules.league,
	kind: "between-splits",
	openDay: 161,
	closeDay: 200,
} as const;
const context = { team: "a", rules, windows: [window], internationals: [] };

describe("W2: market permissions", () => {
	it.each(changes)("allows %s through the last day only", (action) => {
		for (const day of [160, 161, 200, 201]) {
			const input = { ...context, day };
			expect(marketPermission(action, input)).toEqual(
				day === 161 || day === 200 ? allowed : closed,
			);
			expect(marketPermission("renew", input)).toEqual(allowed);
		}
		expect(
			marketPermission(action, {
				...context,
				rules: rulesFor("LCK"),
				day: 180,
			}),
		).toEqual(closed);
	});

	it("expires an unanswered offer at the end of the last day even if just made", () => {
		expect(pendingOfferAtDayEnd(window, 199)).toBeUndefined();
		expect(pendingOfferAtDayEnd(window, 200)).toBe("expired");
	});
});

describe("W3: international roster locks", () => {
	const playIn = {
		team: "a",
		competition: "msi",
		firstSeriesDay: 176,
		eliminated: false,
	};
	const input = { ...context, internationals: [playIn] };
	it.each(changes)(
		"blocks %s from the team's lock day through progression to the main event",
		(action) => {
			expect(marketPermission(action, { ...input, day: 172 })).toEqual(allowed);
			for (const day of [173, 176, 183]) {
				expect(marketPermission(action, { ...input, day })).toEqual(closed);
				expect(marketPermission("renew", { ...input, day })).toEqual(allowed);
			}
			expect(
				marketPermission(action, { ...input, day: 178, team: "b" }),
			).toEqual(allowed);
			expect(
				marketPermission(action, {
					...input,
					day: 178,
					internationals: [{ ...playIn, eliminated: true }],
				}),
			).toEqual(allowed);
		},
	);

	it("uses each team's first series and domestic rule, even with multiple events", () => {
		const internationals = [
			{
				...playIn,
				competition: "first-stand",
				firstSeriesDay: 70,
				eliminated: true,
			},
			{ ...playIn, firstSeriesDay: 182 },
		];
		const direct = {
			...context,
			internationals,
			rules: { ...rules, rosterLockDays: 5 },
		};
		for (const entries of [internationals, [...internationals].reverse()]) {
			const both = { ...direct, internationals: entries };
			expect(marketPermission("sign", { ...both, day: 176 })).toEqual(allowed);
			expect(marketPermission("sign", { ...both, day: 177 })).toEqual(closed);
		}
	});
});
