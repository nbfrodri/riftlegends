import { type PlayerAttribute, ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerCore } from "../career/career.fixtures";
import { startClub } from "../career/reputation";
import { indexContent } from "../content/content-index";
import { ceilDiv, idiv } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";
import { playerMarketValue } from "./value";

// Plan 30 §8, M2 (#1678), slow group: the market values of a real career on
// its first day against the published figures of §8.4. The own hidden peaks
// change with the career seed, so every band holds for each of the seeds.

const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);
const EAST = ["LCK", "LPL"];
const WEST = ["LEC", "LCS"];
/** One player in this many is the top 1 %. */
const TOP_ONE_IN = 100;

function openCareer() {
	const game = careerCore();
	game.send("career.create", {
		team: "Hanwha Life Esports",
		content: "real",
		seed: 1,
	});
	const career = game.session().state.career;
	const season = career?.season.season;
	if (!career || !season) throw new Error("no career");
	return { content: career.content, season };
}

/** Every player on the first day: no series played and no titles yet. */
function squads() {
	const { content, season } = openCareer();
	const { players } = content.content;
	const teams = [...season.graph.teams.values()];
	const leagueOf = new Map<string, string>(
		teams.map(({ id, competition }) => [id, competition]),
	);
	const attributes = new Map<string, Readonly<Record<PlayerAttribute, number>>>(
		content.match.players.map((player) => [player.id, player.attributes]),
	);
	const starters = new Set<string>(
		[...indexContent(content.content).rosters.values()].flatMap((roster) =>
			[...roster.values()].map(({ id }) => id),
		),
	);
	const today = `${season.year}-01-15`;
	const medians = roleMedianAges(players, today);
	return players.map((player) => {
		const league = leagueOf.get(player.team);
		const own = attributes.get(player.id);
		if (!league || !own) throw new Error(`Incomplete player ${player.id}`);
		return {
			league,
			starter: starters.has(player.id),
			input: {
				id: player.id,
				role: player.role,
				age: developmentAge(player, today, medians).age,
				attributes: own,
				remainders: {},
				level: player.level,
				leagueLevel: startClub(teams, player.team)?.level ?? 0,
				form: null,
				titles: { league: 0, international: 0 },
			},
		};
	});
}

const descending = (values: readonly number[]) =>
	[...values].sort((a, b) => b - a);

function median(values: readonly number[]) {
	const sorted = descending(values);
	const upper = sorted[ceilDiv(sorted.length, 2) - 1];
	const lower = sorted[idiv(sorted.length, 2)];
	if (upper === undefined || lower === undefined) throw new Error("no values");
	return (upper + lower) / 2;
}

/** The value that opens the top 1 % (nearest rank). */
function topPercent(values: readonly number[]) {
	const value = descending(values)[ceilDiv(values.length, TOP_ONE_IN) - 1];
	if (value === undefined) throw new Error("no values");
	return value;
}

function inBand(value: number, low: number, high: number, label: string) {
	expect.soft(value, label).toBeGreaterThanOrEqual(low);
	expect.soft(value, label).toBeLessThanOrEqual(high);
}

describe("M2: the market value scale of a real career", () => {
	const players = squads();
	const scales = SEEDS.map((seed) => {
		const valued = players.map((player) => ({
			...player,
			value: playerMarketValue(player.input, seed).value,
		}));
		const of = (leagues: readonly string[]) =>
			valued.filter(({ league }) => leagues.includes(league));
		const starters = (...leagues: string[]) =>
			of(leagues).filter(({ starter }) => starter);
		const medianOf = (...leagues: string[]) =>
			median(starters(...leagues).map(({ value }) => value));
		return { seed, of, starters, medianOf };
	});

	it("has the top 1 % of LCK and LPL between 3 and 8 M$", () => {
		for (const { seed, of } of scales) {
			const top = topPercent(of(EAST).map(({ value }) => value));
			inBand(top, 3_000_000, 8_000_000, `seed ${seed}`);
		}
	});

	it("has the best of each role across LEC and LCS between 1 and 3 M$", () => {
		for (const { seed, starters } of scales) {
			for (const role of ROLES) {
				const [best = 0] = descending(
					starters(...WEST)
						.filter(({ input }) => input.role === role)
						.map(({ value }) => value),
				);
				inBand(best, 1_000_000, 3_000_000, `seed ${seed}, ${role}`);
			}
		}
	});

	it("has the median starter of the four leagues between 0.3 and 1 M$", () => {
		for (const { seed, medianOf } of scales) {
			inBand(medianOf(...EAST, ...WEST), 300_000, 1_000_000, `seed ${seed}`);
		}
	});

	it("orders the medians: LCK and LPL, LEC and LCS, LCP, CBLOL", () => {
		const ORDER = [EAST, WEST, ["LCP"], ["CBLOL"]];
		for (const { seed, medianOf } of scales) {
			for (const [index, lower] of ORDER.slice(1).entries()) {
				for (const above of ORDER[index] ?? []) {
					for (const below of lower) {
						expect
							.soft(medianOf(above), `seed ${seed}, ${above} over ${below}`)
							.toBeGreaterThanOrEqual(medianOf(below));
					}
				}
			}
		}
	});
});
