import { type MatchContent, PLAYER_ATTRIBUTES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";

/** The five attributes of plan 34; issues #906 to #909 make the game read them. */
const NEW = [
	"lanePressure",
	"matchupKnowledge",
	"skirmishing",
	"workEthic",
	"teamwork",
] as const;

/** The fictional content with the five new attributes of every player at `value`. */
const withNew = (value: number): MatchContent => {
	const { match } = matchSetup();
	return {
		...match,
		players: match.players.map((p) => ({
			...p,
			attributes: {
				...p.attributes,
				...Object.fromEntries(NEW.map((key) => [key, value])),
			},
		})),
	};
};

describe("the five attributes of plan 34 (N3)", () => {
	it("are player attributes", () => {
		expect(PLAYER_ATTRIBUTES).toEqual(expect.arrayContaining([...NEW]));
	});

	it.each([1, 42, 2026])("do not change a game yet (seed %i)", (seed) => {
		const play = (value: number) =>
			playGame(matchSetup({ seed, match: withNew(value) })).facts;
		expect(play(0)).toEqual(play(100));
		expect(play(0)).toEqual(playGame(matchSetup({ seed })).facts);
	});
});
