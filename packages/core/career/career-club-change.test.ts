import { beforeAll, describe, expect, it } from "vitest";
import type { SeasonContent } from "../competition/handlers";
import { quickDay } from "../competition/quick-season.fixtures";
import { packagedDraftContent } from "../content";
import { CONTENT_VERSION } from "../version";
import type { Career } from "./career";
import {
	careerCore,
	type Fact,
	playToTheEnd,
	shortLeague,
} from "./career.fixtures";
import { boardObjectives } from "./objectives";

// Plan 14 §6.2, C7 and D10 (#1101): an offer taken in the middle of a season.
// The user goes on with the new club's season from that point, its board asks
// only for what is left, and it cannot sack in that season. The offer is built
// into the state: the vacancies that bring it in a real career are #1604.

type Game = ReturnType<typeof careerCore>;

/**
 * A league of six where Shoal's players are at 0. Shoal is the second seed,
 * so its board asks for the final, which it misses.
 */
const shoalAtZero = (): SeasonContent => {
	const match = shortLeague(6);
	return {
		content: packagedDraftContent,
		match: {
			...match,
			players: match.players.map((player) =>
				player.id.startsWith("shoal-")
					? {
							...player,
							attributes: Object.fromEntries(
								Object.keys(player.attributes).map((key) => [key, 0]),
							) as typeof player.attributes,
						}
					: player,
			),
		},
		version: CONTENT_VERSION,
	};
};

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

const withCareer = (game: Game, over: Partial<Career>) => {
	const session = game.session();
	game.restore({
		...session,
		state: { ...session.state, career: { ...careerOf(game), ...over } },
	});
};

const offer = {
	offerId: "offer-2026-9-shoal",
	team: "shoal",
	expires: 900,
	kind: "vacancy",
} as const;

/** Made-up results in which Shoal misses the final. */
const SHOAL_MISSES = 0;

/** The next `days` of the season, with made-up results instead of games. */
function skipDays(game: Game, days: number) {
	const session = careerOf(game).season;
	let { season } = session;
	for (let day = 0; day < days && season; day++)
		season = quickDay(season, SHOAL_MISSES)?.season;
	if (!season) throw new Error("the season is over");
	withCareer(game, { season: { ...session, season } });
}

/** A career in the middle of its regular season, with an offer from Shoal. */
function midSeason() {
	const game = careerCore({ fictional: shoalAtZero });
	game.send("career.create", { team: "forge", content: "fictional", seed: 5 });
	// Two days of the league of six: every team has played.
	skipDays(game, 2);
	withCareer(game, {
		offers: [offer],
		// A season the old board would sack after: the new one does not know it.
		history: [{ season: 2025, objectives: [{ id: "x", met: false }] }],
	});
	return game;
}

describe("C7 a change of club in the middle of a season", () => {
	it("leaves behind what the sporting director was told", () => {
		const game = midSeason();
		game.send("market.instruct", { maxFee: 5 });
		expect(careerOf(game).directorLimits).toEqual({ maxFee: 5 });
		game.send("career.acceptOffer", { offerId: offer.offerId });
		expect(careerOf(game)).not.toHaveProperty("directorLimits");
	});

	it("goes on with the new club's season from that point", () => {
		const game = midSeason();
		const records = game.season()?.season?.records;
		const played = [...(records?.values() ?? [])];
		expect(played.some(({ teams }) => teams.includes("shoal"))).toBe(true);
		const facts = game.send("career.acceptOffer", { offerId: offer.offerId });
		const set = facts.find(({ type }) => type === "career.objectivesSet");
		const season = game.season()?.season;
		if (!season) throw new Error("no season");
		// Shoal's series so far were the AI's, and stay as they were played.
		expect(season.records).toBe(records);
		expect(season.humanTeam).toBe("shoal");
		// The regular season is under way: the league's objective is still open.
		const board = boardObjectives(
			{ competitions: season.formats, teams: [...season.graph.teams.values()] },
			"shoal",
		);
		expect(set).toMatchObject(board);
		expect(board.objectives).toMatchObject([{ target: "final" }]);
		// Its split is under way: missed, it takes no trust (decision of 16-12).
		expect(careerOf(game).objectives).toMatchObject([
			{ target: "final", inherited: true },
		]);
		// The user plays Shoal's last series of five, and then only the final is
		// played: it settles the objective.
		skipDays(game, 2);
		const recorded = () => game.season()?.season?.records.size;
		const shoals = playToTheEnd(
			game,
			"shoal",
			undefined,
			() => recorded() === 15,
		);
		expect(game.season()?.human?.series.fixture.teams).toContain("shoal");
		skipDays(game, 1);
		const rest = [...shoals, ...playToTheEnd(game, "shoal")];
		const resolved = rest.filter(
			({ type }) => type === "career.objectiveResolved",
		);
		expect(resolved.map(({ objective }) => objective)).toEqual(
			board.objectives.map(({ id }) => id),
		);
		expect(resolved.every(({ met }) => met === false)).toBe(true);
		// Every objective missed after a failed season: not with a new club (D10).
		expect(rest.some(({ type }) => type === "career.sacked")).toBe(false);
		const { board: trust } = game.query("career.overview", {}) as {
			board: { trust: number };
		};
		expect(trust.trust).toBe(10000);
		game.send("career.nextSeason", {});
		expect(careerOf(game).history).toMatchObject([
			{ season: 2026, protected: true },
		]);
	});

	describe("once its season is over", () => {
		let game: Game;
		beforeAll(() => {
			game = careerCore({ fictional: shoalAtZero });
			game.send("career.create", {
				team: "forge",
				content: "fictional",
				seed: 5,
			});
			playToTheEnd(game, "forge");
		});

		it("asks for nothing that is already decided, and its season still counts as the first", () => {
			withCareer(game, { offers: [offer] });
			const facts: Fact[] = game.send("career.acceptOffer", {
				offerId: offer.offerId,
			});
			expect(
				facts.find(({ type }) => type === "career.objectivesSet")?.objectives,
			).toEqual([]);
			expect(careerOf(game).objectives).toEqual([]);
			// That season, without verdicts, is still the new board's protected one
			// (D10). A lone miss in the next season cannot sack.
			game.send("career.nextSeason", {});
			expect(careerOf(game).history).toEqual([
				{ season: 2026, objectives: [], protected: true },
			]);
			const next = playToTheEnd(game, "shoal");
			expect(next.some(({ type }) => type === "career.sacked")).toBe(false);
		});
	});

	it("inherits the season's objective once the new club's league has started (real formats)", () => {
		const game = careerCore();
		game.send("career.create", { team: "Hanwha Life Esports", seed: 5 });
		const session = careerOf(game).season;
		let { season } = session;
		// Only the days of the formats: neither the games nor the market count.
		const lckPlayed = () =>
			[...(season?.stages ?? [])].some(
				([key, { played }]) => JSON.parse(key)[0] === "LCK" && played.length,
			);
		while (season && !lckPlayed()) season = quickDay(season)?.season;
		if (!season) throw new Error("the LCK never starts");
		withCareer(game, {
			season: { ...session, season },
			offers: [{ ...offer, team: "Gen.G" }],
		});
		game.send("career.acceptOffer", { offerId: offer.offerId });
		expect(careerOf(game).objectives).toContainEqual(
			expect.objectContaining({ kind: "qualify", inherited: true }),
		);
	});
});
