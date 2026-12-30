import { ROLES } from "@rift-legends/contracts";
import { expect, it, vi } from "vitest";
import type { ChampionKind } from "../champion-kind";
import type { Game } from "./bands";
import { kindBandRows } from "./kind-bands";

vi.mock("./pro-dpm", () => ({
	poolDpm: () => Object.fromEntries(ROLES.map((r) => [r, [200, 400, 600]])),
}));

function game({
	end = 1800,
	kind = "carry" as ChampionKind,
	kills = 100,
	top = 24,
	damage = 24,
	dpm = 400,
	bot = 20,
} = {}): Game {
	const line = Object.fromEntries(
		ROLES.map((role) => {
			const share = role === "bot" ? bot : 10;
			return [
				role,
				role === "top"
					? { kills: top, damageShare: damage, dpm }
					: { kills: share, damageShare: share, dpm: 0 },
			];
		}),
	);
	const kinds = Object.fromEntries(ROLES.map((r) => [r, kind]));
	return { pace: { end }, teams: [{ line, kinds, kills }] } as unknown as Game;
}

const find = (games: Game[], prefix: string, pool = "real") =>
	kindBandRows(pool, games).find((row) => row.band.startsWith(prefix));

it("requires 100 lines per role and kind, excluding kill-less teams only for K6", () => {
	const games = Array(99).fill(game());
	games.push(game({ kind: "tank" }));
	expect(find(games, "K7 top carry")).toBeUndefined();
	games.push(game({ kills: 0, top: 0 }));
	expect(find(games, "K7 top carry")).toMatchObject({
		measured: "24.0",
		holds: true,
	});
	expect(find(games, "K6 top carry")).toBeUndefined();
	games.push(game());
	expect(find(games, "K6 top carry", "real-champions")).toMatchObject({
		measured: "24.0",
		holds: true,
	});
	// Only 15 pro carry junglers.
	expect(find(games, "K6 jungle carry")).toBeUndefined();
	expect(find(games, "K7 jungle carry")).toBeUndefined();
	expect(kindBandRows("control", games)).toHaveLength(7);
});

it.each([
	[2028, 21.77, true],
	[2026, 21.75, false],
	[2727, 25.75, true],
	[2728, 25.77, false],
] as const)("checks top carry kills %i and damage %f", (top, damage, holds) => {
	const games = Array(100).fill(game({ kills: 10_000, top, damage }));
	expect(find(games, "K6 top carry")?.holds).toBe(holds);
	expect(find(games, "K7 top carry")?.holds).toBe(holds);
});

it.each([
	[16.94, true],
	[16.92, false],
	[19.92, true],
	[19.94, false],
] as const)("subtracts under-28 damage from 34+ damage %f", (damage, holds) => {
	const games = [
		game({ end: 1679, damage: 20 }),
		game({ end: 1680, damage: 50 }),
		game({ end: 2039, damage: 60 }),
		game({ end: 2040, damage }),
	];
	expect(find(games, "K7 top damage", "control")?.holds).toBe(holds);
});

it.each([20, 10, 9])("requires support below bot at %i", (bot) => {
	const games = [game({ bot })];
	expect(find(games, "K6 support / ADC")?.holds).toBe(bot === 20);
	expect(find(games, "K7 support / ADC")?.holds).toBe(bot === 20);
});

it.each([
	[180, 380, 540, true],
	[220, 420, 660, true],
	[179, 400, 600, false],
	[200, 421, 600, false],
	[200, 400, 661, false],
] as const)("checks K47 at %i / %i / %i", (low, mid, high, holds) => {
	const games = [high, low, mid].map((dpm) => game({ dpm }));
	expect(find(games, "K47 top")).toMatchObject({
		measured: `${low} / ${mid} / ${high}`,
		holds,
	});
});

it("reports zero percentiles for an empty real pool", () => {
	expect(find([], "K47 top")).toMatchObject({
		measured: "0 / 0 / 0",
		holds: false,
	});
});
