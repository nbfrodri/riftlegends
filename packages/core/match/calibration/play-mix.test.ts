import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { TEMPLATES } from "../fixtures/identities";
import { COUNTS, playMix } from "./play-mix";
import { FULL_TEAMS, SPLIT_SIDE_TURRETS } from "./pro-bands";

// K10 (plan 08, #355): the composition decides the mix of plays. 600 games
// per identity, 300 on each side, against the same balanced rival.

const PER_SIDE = 300;
const mixes = Object.fromEntries(
	(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((id) => [
		id,
		lazy(() => playMix(id, PER_SIDE)),
	]),
) as Record<keyof typeof TEMPLATES, () => ReturnType<typeof playMix>>;

const between = (value: number, min: number, max: number) => {
	expect(value).toBeGreaterThanOrEqual(min);
	expect(value).toBeLessThanOrEqual(max);
};

it("counts full teams in the pits from 14:00 but in the jungle only from 20:00", () => {
	const fight: MatchEvent = {
		game: 1,
		kind: "fight",
		side: "red",
		initiator: "blue",
		minute: 20,
		second: 59,
		zone: "jungle-blue-top",
		kills: [],
		causes: [],
		chance: 5000,
		gold: { blue: 0, red: 0 },
	};
	expect(COUNTS.fiveOnFive(fight, "blue")).toBe(false);
	expect(COUNTS.fiveOnFive({ ...fight, minute: 21, second: 0 }, "blue")).toBe(
		true,
	);
	expect(
		COUNTS.fiveOnFive(
			{ ...fight, zone: "dragon-pit", minute: 15, second: 0 },
			"blue",
		),
	).toBe(true);
});

it("the limits of the fights of five are the lowest and highest league's mean, three standard errors further", () => {
	const games: Record<string, number> = timelines.games;
	const leagues = Object.entries(timelines.bands.k10.leagues)
		.map(([league, { fights, squares }]) => {
			const played = games[league] ?? 0;
			const mean = fights / played;
			return { mean, variance: (squares / played - mean ** 2) / played };
		})
		.sort((a, b) => a.mean - b.mean);
	const [low, high] = [leagues.at(0), leagues.at(-1)];
	expect(leagues).toHaveLength(5);
	/** How many standard errors `limit` is from the league's mean. */
	const errors = (limit: number, league = low) =>
		(limit - (league?.mean ?? 0)) ** 2 / (league?.variance ?? 0);
	expect(FULL_TEAMS.min).toBeLessThan(low?.mean ?? 0);
	expect(FULL_TEAMS.max).toBeGreaterThan(high?.mean ?? 0);
	expect(errors(FULL_TEAMS.min)).toBeCloseTo(9, 0);
	expect(errors(FULL_TEAMS.max, high)).toBeCloseTo(9, 0);
});

describe("K10 · play mix by composition", () => {
	it("poke starts 2 to 5 sieges, at least one more than engage", () => {
		const { sieges } = mixes.siege();
		between(sieges, 2, 5);
		expect(sieges - mixes.collapse().sieges).toBeGreaterThanOrEqual(1);
	}, 600_000);

	it("engage starts at least one more fight of five than poke", () => {
		expect(
			mixes.collapse().fiveOnFive - mixes.siege().fiveOnFive,
		).toBeGreaterThanOrEqual(1);
	}, 600_000);

	// The pros' fights have no known starter, so the total of both teams is
	// what compares (#1898; user, 23-12).
	it("a game with an engage draft has the pros' fights of five, counting both teams", () => {
		between(mixes.collapse().fullTeams, FULL_TEAMS.min, FULL_TEAMS.max);
	}, 600_000);

	it(`split takes on average more side turrets than front-to-back, at most ${SPLIT_SIDE_TURRETS.max} more (pro ${SPLIT_SIDE_TURRETS.pro})`, () => {
		const more = mixes.sidelanes().sideTowers - mixes.backline().sideTowers;
		expect(more).toBeGreaterThan(0);
		expect(more).toBeLessThanOrEqual(SPLIT_SIDE_TURRETS.max);
	}, 600_000);

	it("tempo takes 1 to 2 more early objectives than scaling", () => {
		between(
			mixes.earlyTempo().earlyObjectives - mixes.lateScaling().earlyObjectives,
			1,
			2,
		);
	}, 600_000);
});
