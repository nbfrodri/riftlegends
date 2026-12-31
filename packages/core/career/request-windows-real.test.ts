import { beforeAll, describe, expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import { nextSlot } from "../competition/season-views";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { careerOf, change, type MarketGame } from "./market.fixtures";

// Plan 17, R1 to R3 (#1618) with the packaged real content, seed 7: the second
// window between splits opens on day 168 for three leagues, and no series is
// played from then to 175: the career rests on it (#1741). Nobody may lose their requests for how they play on.

const OPENS = 168;
const RESUMES = 175;

const dayIn = (game: MarketGame) =>
	game.query("season.overview", {}).day as number;

const game: MarketGame = careerCore();
let eve: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game.send("career.create", {
		team: "Team Liquid",
		content: "real",
		seed: 7,
	});
}, 180_000);
// A hook per part: half a year is too much for one on a busy machine (#1967).
for (const until of [40, 100, 135, OPENS])
	beforeAll(() => {
		playToTheEnd(
			game,
			"Team Liquid",
			() => 100,
			() => dayIn(game) >= until,
		);
		eve = game.session();
	}, 180_000);

/** What `team`'s players ask until the leagues have resumed. */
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
		() => dayIn(game) > RESUMES,
	)
		.filter(({ type }) => type === "player.requested")
		.map(({ position: _, ...fact }) => fact);
}

describe("a window that opens between two days with series", () => {
	it("opens while the leagues rest", () => {
		game.restore(eve);
		expect(dayIn(game)).toBe(OPENS);
		const slot = nextSlot(careerOf(game).season.season as RunningSeason);
		expect(slot?.day).toBe(RESUMES);
		expect(slot?.teams).toContain("Ninjas in Pyjamas.CN");
	});

	it.each(["Shopify Rebellion", "Bilibili Gaming", "Ninjas in Pyjamas.CN"])(
		"has %s's players ask, however many series a command plays",
		(team) => {
			const whole = askedBy(team, 100);
			expect(whole).not.toEqual([]);
			expect(askedBy(team, 1)).toEqual(whole);
			expect(askedBy(team, 2)).toEqual(whole);
		},
	);
});
