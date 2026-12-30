import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { diversOf, divesOf, invadesOf, roamKillsOf } from "./variety-kills";

const roles = new Map<string, Role>([
	["b", "top"],
	["m", "mid"],
	["s", "support"],
	["r", "mid"],
]);
const sides = new Map<string, Side>([
	["b", "blue"],
	["m", "blue"],
	["s", "blue"],
	["r", "red"],
]);

const death = { killer: "b", victim: "r", assists: [] };
const play = (over: Partial<MatchEvent> = {}) =>
	({
		kind: "fight",
		side: "blue",
		zone: "lane-top",
		minute: 14,
		second: 59,
		kills: [death],
		...over,
	}) as MatchEvent;

it("counts both sides under towers only for eligible plays", () => {
	const events = (["gank", "lane", "kill", "fight", "dive"] as const).map(
		(kind) => play({ kind, tier: 1, initiator: "red" }),
	);
	expect(
		divesOf([...events, play(), play({ kind: "roam", tier: 2 })], sides),
	).toEqual({ diveKills: 4, diverDeaths: 1 });
	expect(diversOf(play({ kind: "dive", side: "red" }))).toBe("red");
	expect(divesOf([], sides)).toEqual({ diveKills: 0, diverDeaths: 0 });
});

it("checks each death against 2:00 and 14:00 in the victim's jungle", () => {
	const kills = [death, { ...death, fightSecond: 1 }];
	expect(
		invadesOf(
			[
				play({ minute: 2, kills }),
				play({ zone: "jungle-red-top", kills }),
				play({ zone: "jungle-blue-top" }),
				play({
					zone: "jungle-blue-bot",
					kills: [{ killer: "r", victim: "b", assists: [] }],
				}),
			],
			sides,
		),
	).toEqual({ deathsBefore2: 1, ownJungleKills: 2 });
});

it.each([
	["lane-top", 2],
	["lane-mid", 1],
	["lane-bot", 1],
	["jungle-red-top", 0],
] as const)(
	"counts eligible roamers in %s only before 14:00",
	(zone, count) => {
		const kills = [
			{ ...death, killer: "m" },
			{ ...death, assists: ["s"] },
			{ ...death, assists: ["r"] },
			{ ...death, killer: "m", assists: ["s"], fightSecond: 1 },
			death,
		];
		expect(roamKillsOf([play({ zone, kills })], roles, sides)).toBe(count);
	},
);
