import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	type ChampionPick,
	championDeathsOf,
	rateRatio,
} from "./champion-deaths";

// K73 (#1548): who dies by his champion, counted as the pros' `pro-champions`:
// laners' gank kills and dive kills by mobility, supports' fight deaths by
// range, as rate ratios per pick over strata.

const players: [string, Side, Role][] = [
	["b-top", "blue", "top"],
	["b-jungle", "blue", "jungle"],
	["b-mid", "blue", "mid"],
	["b-bot", "blue", "bot"],
	["b-support", "blue", "support"],
	["r-top", "red", "top"],
	["r-jungle", "red", "jungle"],
	["r-mid", "red", "mid"],
	["r-bot", "red", "bot"],
	["r-support", "red", "support"],
];
const picks = new Map<string, ChampionPick>(
	players.map(([id, side, role]) => [
		id,
		{
			side,
			role,
			mobile: side === "blue",
			melee: role === "support" && side === "red",
		},
	]),
);

const event = (
	partial: Partial<MatchEvent> & Pick<MatchEvent, "kills">,
): MatchEvent =>
	({
		kind: "gank",
		side: "red",
		zone: "lane-top",
		minute: 6,
		second: 0,
		gold: { blue: 0, red: 0 },
		causes: [],
		chance: 5000,
		...partial,
	}) as MatchEvent;

const kill = (killer: string, victim: string, assists: string[] = []) => ({
	killer,
	victim,
	assists,
});

describe("K73 · deaths by champion of one game", () => {
	it("counts a laner's gank kill only before 14:00, in a lane, with the killer's jungler", () => {
		const events = [
			event({ kills: [kill("r-top", "b-top", ["r-jungle"])] }),
			event({ kills: [kill("r-top", "b-top")], minute: 7 }),
			event({ kills: [kill("r-top", "b-top", ["r-jungle"])], minute: 16 }),
			event({
				kills: [kill("b-top", "r-top", ["b-jungle"])],
				zone: "jungle-red-top",
			}),
		];
		const { mobility } = championDeathsOf(events, picks);
		const top = (side: Side) =>
			mobility.find(
				(row) => row.player === `${side === "blue" ? "b" : "r"}-top`,
			);
		expect(top("blue")).toMatchObject({ key: "top:false", group: 1, gank: 1 });
		expect(top("red")).toMatchObject({ key: "top:false", group: 0, gank: 0 });
		expect(mobility.some((row) => row.player.endsWith("jungle"))).toBe(false);
	});

	it("counts a dive kill of the tower's side, not the divers' deaths", () => {
		const events = [
			event({
				kind: "dive",
				initiator: "red",
				tier: 1,
				kills: [kill("r-mid", "b-mid"), kill("b-top", "r-top")],
				zone: "lane-mid",
			}),
		];
		const { mobility } = championDeathsOf(events, picks);
		const of = (player: string) =>
			mobility.find((row) => row.player === player);
		expect(of("b-mid")?.dive).toBe(1);
		expect(of("r-top")?.dive).toBe(0);
	});

	it("splits the deaths under the own tower into gank kills and the rest, as the pros (#1548)", () => {
		const events = [
			event({
				kind: "gank",
				tier: 1,
				kills: [kill("r-top", "b-top", ["r-jungle"])],
				zone: "lane-top",
			}),
			event({
				kind: "dive",
				initiator: "red",
				tier: 1,
				minute: 8,
				kills: [kill("r-top", "b-top")],
				zone: "lane-top",
			}),
		];
		const { mobility } = championDeathsOf(events, picks);
		expect(mobility.find((row) => row.player === "b-top")).toMatchObject({
			dive: 2,
			towerGank: 1,
			towerOther: 1,
		});
	});

	it("counts a support's deaths in moments of two deaths or more, by range and mobility", () => {
		const events = [
			event({ kind: "fight", minute: 20, kills: [kill("b-mid", "r-support")] }),
			event({
				kind: "fight",
				minute: 20,
				second: 10,
				kills: [kill("r-mid", "b-mid")],
			}),
			event({ kind: "kill", minute: 30, kills: [kill("r-mid", "b-support")] }),
		];
		const { melee } = championDeathsOf(events, picks);
		expect(melee).toContainEqual({
			player: "r-support",
			key: "false",
			group: 1,
			fight: 1,
		});
		expect(melee).toContainEqual({
			player: "b-support",
			key: "true",
			group: 0,
			fight: 0,
		});
	});
});

describe("K73 · rate ratio", () => {
	it("weighs each stratum n1·n0 / (n1 + n0) and skips one without both groups", () => {
		const rows = [
			{ key: "a", group: 0 as const, deaths: 2 },
			{ key: "a", group: 1 as const, deaths: 1 },
			{ key: "b", group: 1 as const, deaths: 5 },
		];
		expect(rateRatio(rows)).toBeCloseTo(0.5, 6);
		expect(rateRatio([])).toBe(1);
	});
});
