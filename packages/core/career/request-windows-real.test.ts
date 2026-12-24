import { beforeAll, describe, expect, it } from "vitest";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { careerOf, change, type MarketGame } from "./market.fixtures";

// Plan 17, R1 to R3 (#1618) with the packaged real content, seed 7: the first
// window between splits opens on day 63 for five leagues, and no series is
// played from 54 to 70. Nobody may lose their requests for how they play on.

const OPENS = 63;
const RESUMES = 70;

const dayIn = (game: MarketGame) =>
	game.query("season.overview", {}).day as number;

const game: MarketGame = careerCore({}, { userAnswersPlayers: true });
let eve: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game.send("career.create", {
		team: "Team Liquid",
		content: "real",
		seed: 7,
	});
	playToTheEnd(
		game,
		"Team Liquid",
		() => 100,
		() => dayIn(game) >= OPENS,
	);
	eve = game.session();
}, 180_000);

/** What `team`'s players ask on the day the leagues resume. */
function askedBy(team: string, batch: number) {
	game.restore(eve);
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	change(game, {
		team,
		season: { ...season, season: { ...season.season, humanTeam: team } },
	});
	return playToTheEnd(
		game,
		team,
		() => batch,
		() => dayIn(game) !== RESUMES,
	)
		.filter(({ type }) => type === "player.requested")
		.map(({ position: _, ...fact }) => fact);
}

describe("a window that opens between two days with series", () => {
	it("opens while the leagues rest", () => {
		game.restore(eve);
		expect(dayIn(game)).toBe(RESUMES);
	});

	// The first series of the day is Bilibili Gaming's. Deep Cross Gaming sold
	// one of its six players in the preseason (#1619).
	it.each([
		["Team Liquid", 2],
		["Deep Cross Gaming", 5],
		["Bilibili Gaming", 3],
	])(
		"has %s's players ask, however many series a command plays",
		(team, asked) => {
			const whole = askedBy(team, 100);
			expect(whole).toHaveLength(asked);
			expect(askedBy(team, 1)).toEqual(whole);
			expect(askedBy(team, 2)).toEqual(whole);
		},
	);
});
