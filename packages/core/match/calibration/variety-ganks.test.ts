import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { loneGanksOf } from "./variety-ganks";

// K72 (#1535): gank kills as the pros count them, alone or not in their moment.

const roles = new Map<string, Role>([
	["b-top", "top"],
	["b-jungle", "jungle"],
	["b-mid", "mid"],
	["r-top", "top"],
	["r-jungle", "jungle"],
	["r-bot", "bot"],
]);
const sides = new Map<string, Side>(
	[...roles.keys()].map((id) => [id, id.startsWith("b-") ? "blue" : "red"]),
);

const event = (
	kind: MatchEvent["kind"],
	minute: number,
	second: number,
	zone: string,
	kills: MatchEvent["kills"],
): MatchEvent =>
	({ kind, minute, second, zone, kills }) as unknown as MatchEvent;
const kill = (killer: string, victim: string, assists: string[] = []) => ({
	killer,
	victim,
	assists,
});

it("counts the lane kills of a laner with the killer's jungler before 14:00, of any kind of play", () => {
	const { proGankKills, loneGankKills } = loneGanksOf(
		[
			// 4:10: blue's jungler kills red's top in top, alone: a lone gank kill.
			event("gank", 5, 10, "lane-top", [kill("b-jungle", "r-top")]),
			// 6:00: blue's top kills red's top with blue's jungler, and 10 s
			// later red's jungler answers on blue's top: two gank kills in a
			// moment of two.
			event("lane", 7, 0, "lane-top", [kill("b-top", "r-top", ["b-jungle"])]),
			event("fight", 7, 10, "lane-top", [kill("r-jungle", "b-top")]),
			// 9:00: a jungler killed in a lane is no gank kill.
			event("gank", 10, 0, "lane-bot", [
				kill("b-mid", "r-jungle", ["b-jungle"]),
			]),
			// 10:00: without the jungler, no gank kill.
			event("lane", 11, 0, "lane-mid", [kill("b-mid", "r-bot")]),
			// 11:00: in the jungle, no gank kill.
			event("fight", 12, 0, "jungle-red-top", [kill("b-jungle", "r-bot")]),
			// 15:00: past 14:00, no gank kill.
			event("gank", 16, 0, "lane-top", [kill("b-jungle", "r-top")]),
		],
		roles,
		sides,
	);
	expect(proGankKills).toBe(3);
	expect(loneGankKills).toBe(1);
});
