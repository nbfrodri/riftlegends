import type { AiContent } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { matchSetup } from "../match/fixtures/setup";
import { playAiSeries } from "./play-series";

// Plan 40, C4: the natures are content the simulation does not read yet
// (#1235 onwards). Changing them changes no fact of a draft or a game.

const withNatures = (
	change: (player: AiContent["players"][number]) => object,
): AiContent => ({
	...fictionalContent,
	players: fictionalContent.players.map((player) => ({
		...player,
		...change(player),
	})),
});

it.each([7, 2026])(
	"an AI draft plays the same with every player a teamfighter or with no natures (seed %i)",
	(seed) => {
		const played = playAiSeries(seed);
		expect(
			playAiSeries(
				seed,
				withNatures(() => ({ nature: { primary: "teamfighter" } })),
			),
		).toEqual(played);
		expect(
			playAiSeries(
				seed,
				withNatures(() => ({ nature: undefined })),
			),
		).toEqual(played);
	},
);

it("a game cannot read them: its content has none", () => {
	const { match } = matchSetup({ seed: 42 });
	for (const player of match.players)
		expect(player).not.toHaveProperty("nature");
});
