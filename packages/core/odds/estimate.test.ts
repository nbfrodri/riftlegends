import { type AiOfTeam, ROLES } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import {
	playSeasonSeries,
	startSeasonSeries,
} from "../competition/season-series";
import { aiStep } from "../draft/ai-step";
import { drafted, loaded, ok, run } from "../draft/match-test-fixture";
import type { SeriesState } from "../draft/series";
import { fictionalMatchContent } from "../match/fixtures/content";
import { clamp } from "../math/int";
import {
	finalOdds,
	gameOdds,
	MAX_ODDS_GAMES,
	type Odds,
	seriesOdds,
} from "./estimate";
import { ODDS_SAMPLES, oddsSeeds } from "./seeds";

const ID = "rift-league/regular/w1-0";
const content = {
	content: fictionalContent,
	match: fictionalMatchContent,
};
const COACHES = ["coach", "coach"] as [AiOfTeam, AiOfTeam];

const fixtureOf = (bestOf: 1 | 3 | 5) => ({
	id: ID,
	teams: ["forge", "shoal"] as const,
	round: 1,
	bestOf,
	priority: "forge",
});
const started = (bestOf: 1 | 3 | 5, seed = 1, set = content) =>
	ok(
		startSeasonSeries(set, fixtureOf(bestOf), seed, {
			fearless: "hard",
			stage: "regular",
		}),
	).state;

/** The running odds after `samples` samples. */
function after(samples: number, odds: Iterable<Odds>): Odds {
	for (const running of odds) if (running.samples === samples) return running;
	throw new Error(`fewer than ${samples} samples`);
}

const reseeded = (state: SeriesState, seed: number): SeriesState => ({
	...state,
	config: state.config && { ...state.config, seed },
});

type Content = typeof content;

/** The same content with every attribute of forge's players moved by `points`. */
const strengthened = (points: number): Content => {
	const forge = new Set(
		content.content.players
			.filter(({ team }) => team === "forge")
			.map(({ id }) => id),
	);
	const players = content.match.players.map((player) =>
		forge.has(player.id)
			? {
					...player,
					attributes: Object.fromEntries(
						Object.entries(player.attributes).map(([key, value]) => [
							key,
							clamp(value + points, 0, 100),
						]),
					) as typeof player.attributes,
				}
			: player,
	);
	return { ...content, match: { ...content.match, players } };
};

/** The same content with shoal's players, coach and plans copied from forge's. */
const twins = (): Content => {
	const { players } = content.content;
	const playerOf = (team: string, role: string) => {
		const found = players.find((p) => p.team === team && p.role === role);
		if (!found) throw new Error(`no ${role} in ${team}`);
		return found;
	};
	const sources = new Map(
		ROLES.map((role) => [playerOf("shoal", role).id, playerOf("forge", role)]),
	);
	const teams = content.match.teams.map((team) => ({ ...team, chemistry: [] }));
	const forge = teams.find(({ id }) => id === "forge");
	return {
		content: {
			...content.content,
			players: players.map((player) => ({
				...player,
				...sources.get(player.id),
				id: player.id,
				team: player.team,
			})),
		},
		match: {
			...content.match,
			players: content.match.players.map((player) => ({
				...player,
				...content.match.players.find(
					({ id }) => id === sources.get(player.id)?.id,
				),
				id: player.id,
			})),
			teams: teams.map((team) =>
				team.id === "shoal" ? { ...team, ...forge, id: "shoal" } : team,
			),
		},
	};
};

describe("before the series", () => {
	test.each([1, 3, 5] as const)(
		"W4: bo%i counts whole series that both coaches draft",
		(bestOf) => {
			const samples = 3;
			const expected = {
				samples,
				games: 0,
				series: [0, 0] as [number, number],
				game: [0, 0] as [number, number],
			};
			for (const seed of oddsSeeds({
				series: ID,
				game: 1,
				moment: "beforeDraft",
			}).slice(0, samples)) {
				const played = playSeasonSeries(
					content,
					fixtureOf(bestOf),
					seed,
					"hard",
					"regular",
				);
				if (!played.ok) throw new Error("rejected");
				const winnerOf = (id: string | undefined) => (id === "forge" ? 0 : 1);
				expected.games += played.state.outcomes.length;
				expected.series[winnerOf(played.winner)]++;
				expected.game[winnerOf(played.state.outcomes[0]?.winner)]++;
			}
			expect(after(samples, seriesOdds(started(bestOf), ID))).toEqual(expected);
		},
		60_000,
	);

	test("W4: the user's team is drafted by its coach", () => {
		const human = ok(
			startSeasonSeries(content, fixtureOf(3), 1, {
				fearless: "hard",
				stage: "regular",
				human: "forge",
			}),
		).state;
		expect(after(3, seriesOdds(human, ID))).toEqual(
			after(3, seriesOdds(started(3), ID)),
		);
	}, 60_000);

	test("W1: the real seed changes nothing, even when it draws the priority", () => {
		// Without a priority of its own, a quick draft draws it from its seed.
		const quick = (seed: number) =>
			ok(
				run(loaded(), "series.start", {
					teams: ["forge", "shoal"],
					format: "bo3",
					fearless: "off",
					timer: true,
					pool: content.content.champions.map(({ id }) => id),
					seed,
					ai: [null, { personality: "architect", difficulty: "hard" }],
				}),
			).state;
		const choosers = new Set<string | null>();
		const odds = [1, 2, 3, 4].map((seed) => {
			const state = quick(seed);
			choosers.add(state.chooser);
			return after(2, seriesOdds(state, ID));
		});
		expect(choosers.size).toBe(2);
		expect(new Set(odds.map((o) => JSON.stringify(o))).size).toBe(1);
	}, 60_000);

	test("W1: estimating leaves the real series as it was", () => {
		const facts = (estimate: boolean) => {
			let state = started(1);
			const log: unknown[] = [];
			while (state.phase !== "over") {
				if (estimate) after(1, seriesOdds(state, ID));
				const step = ok(aiStep(state));
				log.push(...step.facts);
				state = step.state;
			}
			return log;
		};
		expect(facts(true)).toEqual(facts(false));
	}, 60_000);

	test("W5, W6: simulates a fixed number of series within the cap", () => {
		const odds = finalOdds(seriesOdds(started(5), ID));
		expect(odds.samples).toBe(ODDS_SAMPLES);
		expect(odds.series[0] + odds.series[1]).toBe(ODDS_SAMPLES);
		expect(odds.game[0] + odds.game[1]).toBe(ODDS_SAMPLES);
		expect(odds.games).toBeGreaterThanOrEqual(3 * ODDS_SAMPLES);
		expect(odds.games).toBeLessThanOrEqual(MAX_ODDS_GAMES);
		// The worst variance is a fair coin's; the narrowest range is 10 points.
		expect(0.25 / ODDS_SAMPLES).toBeLessThan(0.05 ** 2);
	}, 60_000);
});

describe("a game", () => {
	test("W4: before its draft, game 1 has the odds of the series' samples", () => {
		const { game } = after(4, seriesOdds(started(5), ID));
		expect(after(4, gameOdds(started(5), ID, "beforeDraft"))).toEqual({
			samples: 4,
			games: 4,
			series: [0, 0],
			game,
		});
	});

	test("W4: after its draft, plays the drafted game and nothing else", () => {
		const state = drafted(loaded(), COACHES);
		const samples = 12;
		const game = [0, 0];
		for (const seed of oddsSeeds({
			series: ID,
			game: 1,
			moment: "afterDraft",
		}).slice(0, samples)) {
			const played = ok(run(reseeded(state, seed), "match.play", {})).state;
			(game[played.wins[0]] as number)++;
		}
		expect(after(samples, gameOdds(state, ID, "afterDraft"))).toEqual({
			samples,
			games: samples,
			series: [0, 0],
			game: [game[1], game[0]],
		});
	});

	test("W1: the real seed changes neither moment", () => {
		const state = drafted(loaded(), COACHES);
		for (const moment of ["beforeDraft", "afterDraft"] as const) {
			expect(after(4, gameOdds(reseeded(state, 99), ID, moment))).toEqual(
				after(4, gameOdds(state, ID, moment)),
			);
		}
	});

	test("W4: a later game keeps the series' score, results and used champions", () => {
		const second = ok(run(drafted(loaded(), COACHES), "match.play", {})).state;
		expect(second.game).toBe(2);
		// The loser of game 1 chooses, whatever has been chosen or drafted since.
		const chosen = ok(aiStep(second)).state;
		const odds = after(4, gameOdds(second, ID, "beforeDraft"));
		expect(odds.game[0] + odds.game[1]).toBe(4);
		expect(odds.games).toBe(4);
		expect(after(4, gameOdds(chosen, ID, "beforeDraft"))).toEqual(odds);
	});

	test("W3: identical teams are close to even", () => {
		const { game, samples } = finalOdds(
			gameOdds(started(1, 1, twins()), ID, "beforeDraft"),
		);
		// Three and a half standard errors of a fair coin.
		expect((game[0] / samples - 0.5) ** 2).toBeLessThan(
			(3.5 * 0.5) ** 2 / samples,
		);
	}, 60_000);

	test("W3: a better team is never clearly worse", () => {
		const samples = 40;
		const wins = (points: number, series: string) => {
			const state = drafted(
				{ ...loaded(), match: strengthened(points).match },
				COACHES,
			);
			return after(samples, gameOdds(state, series, "afterDraft")).game[0];
		};
		fc.assert(
			fc.property(
				fc.integer({ min: -40, max: 20 }),
				fc.integer({ min: 5, max: 40 }),
				fc.string({ minLength: 1, maxLength: 8 }),
				(points, gain, series) => {
					// Three standard errors of the difference of two counts of 40.
					const tolerance = 13;
					expect(wins(points + gain, series)).toBeGreaterThan(
						wins(points, series) - tolerance,
					);
				},
			),
			{ numRuns: 4, seed: 1656 },
		);
		// The tolerance hides nothing as large as this.
		expect(wins(30, ID)).toBeGreaterThan(wins(-30, ID) + samples / 4);
	}, 60_000);

	test("rejects a game without a draft, and a series that is not on", () => {
		expect(() => after(1, gameOdds(started(1), ID, "afterDraft"))).toThrow(
			RangeError,
		);
		expect(() => after(1, seriesOdds(loaded(), ID))).toThrow(RangeError);
		const over = ok(
			run(drafted(loaded(), COACHES, { format: "bo1" }), "match.play", {}),
		).state;
		expect(() => after(1, seriesOdds(over, ID))).toThrow(RangeError);
	});
});
