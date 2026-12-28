import type { PlayerPersonality, PlayerRequest } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { hearInPreseason } from "./club-requests";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	marketOf,
	sign,
} from "./market.fixtures";
import { playerIn } from "./market-people";
import { outlook, withMarket } from "./request-wishes";

// Plans 49 and 52 (#1711, #1763): the players of an AI club ask by the rules of
// their personality, the ones of the user's. Forge is the user's club.

const TOP = "shoal-top" as PlayerRequest["player"];
const SUB = "shoal-sub";
const MID = "shoal-mid" as PlayerRequest["player"];
const NOBODY: ReadonlySet<string> = new Set();

/** An AI club whose players all have contracts for years. */
function clubOf(personality: PlayerPersonality) {
	const game = marketCareer({ personality });
	change(game, {
		contracts: careerOf(game).contracts.map((contract) => ({
			...contract,
			untilSeason: 2029,
		})),
	});
	return game;
}

/**
 * What the players of Shoal ask for after a season of five series, all of them
 * in `stage`, of which the substitute played `subPlayed`.
 */
function asked(game: MarketGame, { stage = "playoffs", subPlayed = 5 } = {}) {
	const state = marketOf(game);
	const [league] = state.season.formats;
	const records = Array.from({ length: 5 }, (_, series) => ({
		competition: league?.id,
		stage,
		teams: ["shoal", "forge"],
		games: [{ lines: series < subPlayed ? [{ player: SUB }] : [] }],
	}));
	const closed = { ...state.season, records: new Map(records.entries()) };
	const { career } = hearInPreseason(state.career, closed as never, NOBODY);
	return career.market.requests.filter(({ player }) =>
		player.startsWith("shoal-"),
	);
}

describe("the players of an AI club", () => {
	it("ask to play after sitting out two series of five, if competitors", () => {
		const asks = (personality: PlayerPersonality) =>
			asked(clubOf(personality), { subPlayed: 3 });
		expect(asks("competitor")).toEqual([
			expect.objectContaining({ player: SUB, kind: "minutes" }),
		]);
		expect(asks("balanced")).toEqual([]);
	});

	it("ask once as a window opens, also if the user has just left them", () => {
		const game = clubOf("competitor");
		const refused = {
			player: SUB as PlayerRequest["player"],
			kind: "minutes",
			window: 0,
			until: 0,
			status: "refused",
		} as const;
		const { career } = marketOf(game);
		change(game, withMarket(career, { requests: [refused] }));
		expect(asked(game, { subPlayed: 0 })).toEqual([refused]);
		expect(careerOf(game).market.treatment).toEqual({});
	});

	it("ask to renew two years early if underpaid, if mercenaries", () => {
		const asks = (personality: PlayerPersonality) => {
			const game = clubOf(personality);
			const { year } = marketOf(game).season;
			sign(game, MID, { untilSeason: year + 1, salary: 20_000 });
			// Attached enough not to leave over his wage.
			const { market } = careerOf(game);
			change(game, { market: { ...market, treatment: { [MID]: 100 } } });
			return asked(game);
		};
		expect(asks("mercenary")).toEqual([
			expect.objectContaining({ player: MID, kind: "renew" }),
		]);
		expect(asks("balanced")).toEqual([]);
	});

	it("ask to leave a club that missed the playoffs, if ambitious", () => {
		const asks = (personality: PlayerPersonality, stage: string) => {
			const game = clubOf(personality);
			const { career, ...rest } = marketOf(game);
			const player = playerIn({ career, ...rest }, TOP);
			if (!player) throw new Error("no top");
			const treated = (value: number) =>
				withMarket(
					{ ...career, team: "shoal" as typeof career.team },
					{
						treatment: { [TOP]: value },
					},
				);
			// The least attached he can be and still stay in an ordinary season.
			let edge = -250;
			while (
				edge < 250 &&
				outlook({ ...rest, career: treated(edge) }, player, 0)?.wantsOut
			)
				edge++;
			change(game, { market: treated(edge).market });
			return asked(game, { stage }).filter((request) => request.player === TOP);
		};
		expect(asks("ambitious", "regular")).toEqual([
			expect.objectContaining({ kind: "leave", missedSeason: true }),
		]);
		expect(asks("ambitious", "playoffs")).toEqual([]);
		expect(asks("balanced", "regular")).toEqual([]);
	});
});
