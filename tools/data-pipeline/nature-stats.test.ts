import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { expect, test } from "vitest";
import { expectedDistinct, playerLeans } from "./nature-stats.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";

// Plan 40 §3: per-game metrics relative to the mean of the role and league,
// averaged per player and role.

type Line = RealSnapshot["games"][number]["lines"][number];
const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

/** A whole game: Alpha's and Beta's five, with `changes` per player id. */
const fullGame = (index: number, changes: Record<string, Partial<Line>> = {}) =>
	game(
		index,
		["Alpha", "Beta"].flatMap((team) =>
			ROLES.map((role) => {
				const id = `${team}-${role}`;
				return line(id, {
					team,
					role,
					champion: "Ahri",
					gold: 10000,
					kills: 2,
					deaths: 2,
					assists: 4,
					cs: 200,
					damageToChampions: 15000,
					...changes[id],
				});
			}),
		),
	);

const traits = new Map([
	["Ahri", { archetypes: ["pick" as const], kit: [] }],
	["Janna", { archetypes: ["utility" as const], kit: ["enchanter"] }],
]);

const leansOf = (games: RealSnapshot["games"], id: string, role = "mid") =>
	playerLeans([snapshot(games)], traits).get(`${id}\u0000${role}`);

test("a bigger gold share than the role's mean leans positive, a smaller one negative", () => {
	const games = Array.from({ length: 4 }, (_, i) =>
		fullGame(i, {
			"Alpha-mid": { gold: 14000 },
			"Beta-mid": { gold: 8000 },
		}),
	);
	const rich = leansOf(games, "Alpha-mid")?.leans.goldShare ?? 0;
	const poor = leansOf(games, "Beta-mid")?.leans.goldShare ?? 0;
	expect(rich).toBeGreaterThan(0);
	expect(poor).toBeLessThan(0);
	expect(rich + poor).toBeCloseTo(0, 10);
});

test("counts the games of the role, skipping lines without their figures", () => {
	const games = [
		fullGame(0),
		fullGame(1),
		fullGame(2, { "Alpha-mid": { gold: undefined } }),
		{ ...fullGame(3), lines: fullGame(3).lines.slice(1) },
	];
	expect(leansOf(games, "Alpha-mid")?.games).toBe(2);
	expect(leansOf(games, "Alpha-top", "top")?.games).toBe(2);
});

test("needs three games for a lean", () => {
	const games = [0, 1].map((i) => fullGame(i, { "Alpha-mid": { kills: 5 } }));
	expect(leansOf(games, "Alpha-mid")?.leans.killShare).toBeUndefined();
	const more = [0, 1, 2].map((i) => fullGame(i, { "Alpha-mid": { kills: 5 } }));
	expect(leansOf(more, "Alpha-mid")?.leans.killShare).toBeGreaterThan(0);
});

test("reads play and peel champions from archetypes and kit", () => {
	const games = Array.from({ length: 3 }, (_, i) =>
		fullGame(i, { "Alpha-support": { champion: "Janna" } }),
	);
	const support = leansOf(games, "Alpha-support", "support")?.leans;
	expect(support?.peelChampions).toBeGreaterThan(0);
	expect(support?.playChampions).toBeLessThan(0);
});

test("expected distinct champions in 12 games does not depend on the games played", () => {
	expect(expectedDistinct(Array(24).fill("Ahri"))).toBe(1);
	expect(
		expectedDistinct(Array.from({ length: 12 }, (_, i) => `c${i}`)),
	).toBeCloseTo(12, 10);
	const twice = Array.from({ length: 24 }, (_, i) => `c${i % 12}`);
	expect(expectedDistinct(twice)).toBeGreaterThan(9);
	expect(expectedDistinct(twice)).toBeLessThan(12);
	expect(expectedDistinct(Array(11).fill("Ahri"))).toBeUndefined();
});
