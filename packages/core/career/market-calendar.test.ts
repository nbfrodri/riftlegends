import type { Competition } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import { client, factsOf } from "../competition/season.fixtures";
import { packagedMatchContent } from "../content";
import { min } from "../math/int";
import { lastWindow, marketDays } from "./market-calendar";
import { internationalsOf } from "./market-internationals";

// Plan 17, W1 to W4 (#1617): the days a career's clubs can trade, from the
// formats and the results of the season in play.

const window = (startWeek: number, weeks: number, matchDays = 7) => ({
	startWeek,
	weeks,
	matchDays,
	maxSeriesPerDay: 4,
});
const places = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => ({
		league: "league",
		place: from + i,
	}));
const base = {
	verified: false,
	tiebreakerBestOf: 3,
	tiebreak: ["seriesWins", "seriesLosses", "gameDiff", "headToHead", "draw"],
} as const;
const group = (id: string, index: number) => ({
	id,
	window: window(4, 2, 2),
	entrants: {
		kind: "qualified",
		competition: "groups",
		places: places(1, 8),
		group: { index, count: 2 },
	},
	play: {
		type: "doubleElim",
		size: 4,
		upper: [1, 1],
		lower: [1, 1],
		drop: [[0, 0], [1]],
		lowerSeeds: [],
		grandFinal: null,
		reset: false,
	},
	draw: { pots: 4 },
});
const winnerOf = (stage: string, match: string) => ({
	kind: "bracket",
	stage,
	match,
	result: "winner",
});

/**
 * Two internationals of the real shapes: two groups of double elimination
 * into a knockout (First Stand), and a play-in into a Swiss that direct
 * entrants await, with a knockout (Worlds).
 */
const competitions = [
	{
		...base,
		id: "league",
		kind: "league",
		stages: [
			{
				id: "split",
				window: window(0, 3),
				entrants: {
					kind: "fixed",
					teams: packagedMatchContent.teams.map(({ id }) => id),
				},
				play: { type: "roundRobin", size: 8, rounds: 1, bestOf: 1 },
			},
		],
		slots: [["groups", 8] as const, ["worlds", 7] as const].map(
			([to, count]) => ({
				to,
				rule: "standing",
				stage: "split",
				count,
				cascade: "next",
			}),
		),
	},
	{
		...base,
		id: "groups",
		kind: "international",
		stages: [
			group("a", 1),
			group("b", 2),
			{
				id: "knockout",
				window: window(6, 1),
				entrants: [
					winnerOf("a", "U2-1"),
					winnerOf("b", "U2-1"),
					winnerOf("a", "L2-1"),
					winnerOf("b", "L2-1"),
				],
				play: { type: "singleElim", size: 4, bestOf: [1, 1] },
			},
		],
	},
	{
		...base,
		id: "worlds",
		kind: "international",
		stages: [
			{
				id: "playin",
				window: window(8, 1),
				entrants: {
					kind: "qualified",
					competition: "worlds",
					places: places(6, 7),
				},
				play: { type: "singleElim", size: 2, bestOf: [1] },
			},
			{
				id: "swiss",
				window: window(9, 2),
				entrants: [
					{ kind: "qualified", competition: "worlds", places: places(1, 5) },
					winnerOf("playin", "U1-1"),
				],
				play: {
					type: "swiss",
					size: 6,
					wins: 2,
					losses: 2,
					bestOf: 1,
					decisiveBestOf: 1,
					round1: "pots",
					avoid: [],
				},
			},
			{
				id: "knockout",
				window: window(11, 1),
				entrants: { kind: "standing", stage: "swiss", from: 1, to: 2 },
				play: { type: "singleElim", size: 2, bestOf: [1] },
			},
		],
	},
] as unknown as Competition[];

/** The season as each of its days leaves it, played by the AI to its end. */
function played() {
	const core = client();
	factsOf(core, "season.create", {
		year: 2026,
		seed: 3,
		competitions,
		teams: packagedMatchContent.teams.map(({ id }, i) => ({
			id,
			competition: "league",
			region: "league",
			rank: i + 1,
		})),
	});
	const days: { day: number; season: RunningSeason }[] = [];
	for (;;) {
		const result = core.query("season.overview", {});
		if (!("view" in result)) throw new Error("no season");
		const { day } = result.view as { day: number | null };
		if (day === null) return days;
		factsOf(core, "season.playDay", { day });
		const { season } = core.state();
		if (season) days.push({ day, season });
	}
}

it("W3: keeps a team in an international exactly while it has series left there", () => {
	const days = played();
	const final = days.at(-1)?.season;
	/** The days `team` plays in `competition`, known once the season ended. */
	const daysOf = (competition: string, team: string) =>
		[...(final?.records.values() ?? [])]
			.filter(
				(record) =>
					record.competition === competition &&
					(record.teams as readonly string[]).includes(team),
			)
			.map(({ day }) => day);
	const seen = new Set<string>();
	for (const { day, season } of days)
		for (const entry of internationalsOf(season)) {
			const own = daysOf(entry.competition, entry.team);
			if (!own.length) continue;
			const left = own.some((later) => later > day);
			expect([day, entry, left]).toEqual([
				day,
				{ ...entry, eliminated: !left },
				left,
			]);
			seen.add(`${entry.competition} ${left}`);
			if (own.some((played) => played <= day))
				expect(entry.firstSeriesDay).toBe(own.reduce(min));
		}
	expect([...seen].sort()).toEqual([
		"groups false",
		"groups true",
		"worlds false",
		"worlds true",
	]);
});

const windows = [
	{ league: "a", kind: "offseason", openDay: -44, closeDay: 4 },
	{ league: "b", kind: "offseason", openDay: -44, closeDay: 11 },
	{ league: "a", kind: "between-splits", openDay: 60, closeDay: 70 },
] as const;

it("W4: the market moves when a window opens, every seven days and when it closes", () => {
	expect(marketDays(windows, -1, 100)).toEqual([4, 5, 11, 60, 67, 70]);
	// The day it is played belongs to the next stretch.
	expect(marketDays(windows, 4, 60)).toEqual([4, 5, 11]);
	expect(marketDays(windows, 71, 300)).toEqual([]);
});

it("P4: a negotiation belongs to the last window that opened", () => {
	const league = windows.filter((window) => window.league === "a");
	expect(
		[-60, -1, 4, 59, 60, 300].map((day) => lastWindow(league, day)),
	).toEqual([0, 0, 0, 0, 1, 1]);
});
