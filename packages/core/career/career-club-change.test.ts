import { describe, expect, it } from "vitest";
import type { SeasonContent } from "../competition/handlers";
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

/** A league of four where Shoal's players are at 0: it misses every objective. */
const shoalAtZero = (): SeasonContent => {
	const match = shortLeague(4);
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

/** Plays `days` days, the user's series simulated, and leaves none in play. */
function playDays(game: Game, days: number) {
	for (let played = 0; played < days; ) {
		const pending = game.season()?.season?.pending;
		if (pending) game.send("season.simulateSeries", { series: pending });
		else {
			const { day } = game.query("season.overview", {}) as { day: number };
			game.send("season.playDay", { day });
			played++;
		}
	}
	const pending = game.season()?.season?.pending;
	if (pending) game.send("season.simulateSeries", { series: pending });
}

/** A career in the middle of its regular season, with an offer from Shoal. */
function midSeason() {
	const game = careerCore({ fictional: shoalAtZero });
	game.send("career.create", { team: "forge", content: "fictional", seed: 5 });
	playDays(game, 2);
	withCareer(game, {
		offers: [offer],
		// A season the old board would sack after: the new one does not know it.
		history: [{ season: 2025, objectives: [{ id: "x", met: false }] }],
	});
	return game;
}

describe("C7 a change of club in the middle of a season", () => {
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
		const rest = playToTheEnd(game, "shoal");
		const resolved = rest.filter(
			({ type }) => type === "career.objectiveResolved",
		);
		expect(resolved.map(({ objective }) => objective)).toEqual(
			board.objectives.map(({ id }) => id),
		);
		expect(resolved.every(({ met }) => met === false)).toBe(true);
		// Every objective missed after a failed season: not with a new club (D10).
		expect(rest.some(({ type }) => type === "career.sacked")).toBe(false);
		game.send("career.nextSeason", {});
		expect(careerOf(game).history).toMatchObject([
			{ season: 2026, protected: true },
		]);
	});

	it("asks for nothing that is already decided", () => {
		const game = careerCore({ fictional: shoalAtZero });
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 5,
		});
		playToTheEnd(game, "forge");
		withCareer(game, { offers: [offer] });
		const facts: Fact[] = game.send("career.acceptOffer", {
			offerId: offer.offerId,
		});
		expect(
			facts.find(({ type }) => type === "career.objectivesSet")?.objectives,
		).toEqual([]);
		expect(careerOf(game).objectives).toEqual([]);
	});
});
