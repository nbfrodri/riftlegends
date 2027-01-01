import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { createMatch } from "./state";
import { trackCs } from "./track-cs";

const { blue, red, rules, slots } = createMatch(matchSetup()).context;

/** CS of the top at 10:00, with a lane trade he won for `gold`, as `sim` counts it. */
const topCs = (gold: number, soloKill: boolean, sim?: number) => {
	const farm = trackCs({ blue: 50, red: 50 }, rules, slots, sim);
	const trade: MatchEvent = {
		game: 1,
		minute: 8,
		second: 10,
		kind: "lane",
		side: "blue",
		zone: "lane-top",
		kills: soloKill
			? [
					{
						killer: blue.players.top,
						victim: red.players.top,
						assists: [],
						soloKill,
					},
				]
			: [],
		gold: { blue: gold, red: 0 },
		chance: 5000,
		causes: [],
	};
	farm.record(trade);
	return farm.at("blue", 10, 600)[ROLES.indexOf("top")];
};

test("a lane trade farms the same with its solo kill, which pays nothing of its own (#2186)", () => {
	expect(topCs(rules.economy.kill + 62, true)).toBe(topCs(62, false));
});

test("a game from before 39 farms its lane trades whole, whatever a kill pays today (#2186)", () => {
	// 150 for the lane; 100 for the kill, 50 for assists nobody made and 50 for
	// a solo kill: what those games paid, not what the migrated rules pay.
	expect(topCs(150 + 100 + 50 + 50, true, 38)).toBe(topCs(150, false, 38));
});
