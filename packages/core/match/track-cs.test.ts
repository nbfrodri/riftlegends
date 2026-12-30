import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { createMatch } from "./state";
import { trackCs } from "./track-cs";

test("a lane trade farms the same with its solo kill, which paid 50 more until version 91 (#2186)", () => {
	const { blue, red, rules, slots } = createMatch(matchSetup()).context;
	const { kill } = rules.economy;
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
	// The jungle apart, a minute of farm is worth the same in 90 and today.
	expect(topCs(kill + 62, true)).toBe(topCs(62, false));
	expect(topCs(kill + 62 + 50, true, 90)).toBe(topCs(62, false, 90));
});
