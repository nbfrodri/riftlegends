import { ROLES, type Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import type { ChampionKind } from "../champion-kind";
import type { Game } from "./bands";
import { sample } from "./scenarios";
import { takenRows } from "./taken-bands";

// K60 (plan 42, #1332) on games built by hand: the band reads only the share
// of the damage taken and the kinds of each team.
const played = lazy(() => sample(1, 0, "control")[0] as Game);

const game = (share: number, kind: ChampionKind): Game => {
	const [team] = played().teams;
	if (!team) throw new Error("a played game has teams");
	const of = <T>(value: T) =>
		Object.fromEntries(ROLES.map((role) => [role, value])) as Record<Role, T>;
	const line = Object.fromEntries(
		ROLES.map((role) => [role, { ...team.line[role], takenShare: share }]),
	) as typeof team.line;
	return { ...played(), teams: [{ ...team, line, kinds: of(kind) }] };
};
/** 200 games whose shares go from `low` to `high`. */
const spread = (low: number, high: number, kind: ChampionKind = "tank") =>
	Array.from({ length: 200 }, (_, i) =>
		game(low + ((high - low) * i) / 199, kind),
	);
const holds = (pool: string, games: readonly Game[], band: string) =>
	takenRows(pool, games).find((row) => row.band.startsWith(`K60 ${band} `))
		?.holds;

describe("K60 · damage taken", () => {
	it("holds while P10 and P90 are inside the pros'", () => {
		// The pro top takes from 17.25 to 31.59 % of its team's.
		expect(holds("packaged", spread(18, 31), "top damage")).toBe(true);
		expect(holds("packaged", spread(14, 31), "top damage")).toBe(false);
		expect(holds("packaged", spread(18, 34), "top damage")).toBe(false);
	});

	it("judges the control pool's top against the carry tops, as K6", () => {
		// They take from 15.33 to 23 %.
		expect(holds("control", spread(16, 22), "top damage")).toBe(true);
		expect(holds("control", spread(18, 31), "top damage")).toBe(false);
	});

	it("judges each kind only with real champions and 100 lines or more", () => {
		const tanks = spread(22, 32);
		expect(holds("real", tanks, "top tank")).toBe(true);
		expect(holds("real", spread(18, 31), "top tank")).toBe(false);
		expect(holds("real", tanks.slice(0, 99), "top tank")).toBeUndefined();
		expect(holds("packaged", tanks, "top tank")).toBeUndefined();
		// 4 pro lines are too few to judge a tank ADC.
		expect(holds("real", tanks, "bot tank")).toBeUndefined();
	});
});
