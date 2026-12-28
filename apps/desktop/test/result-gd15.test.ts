import { ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { goldDiffAt15, soloKillsOf } from "../src/renderer/draft/result-data";

// #1300: GD@15 is a player's gold minus the gold of the rival in the same
// role at 15:00, whatever side or order the teams have.

const blue = ROLES.map((role) => `b-${role}`);
const red = ROLES.map((role) => `r-${role}`);

/** The lines and the minute-15 players, `first` team listed first. */
function map(golds: readonly number[], first: "blue" | "red" = "blue") {
	const players = [...blue, ...red].map((player, i) => ({
		player,
		gold: golds[i] ?? 0,
	}));
	const ordered =
		first === "blue" ? players : [...players.slice(5), ...players.slice(0, 5)];
	const lines = ordered.map(({ player }, i) => ({
		player,
		role: ROLES[i % 5] ?? "top",
	}));
	const snapshots = [14, 15, 16].map((minute) => ({
		minute,
		players: ordered.map(({ player, gold }) => ({
			player,
			gold: minute === 15 ? gold : gold + minute,
		})),
	}));
	return { lines, snapshots };
}

describe("goldDiffAt15", () => {
	it("gives each player the gold over the same role of the other team at 15:00", () => {
		const golds = [5000, 6000, 7000, 8000, 4000, 5500, 5000, 7000, 7600, 4400];
		const { lines, snapshots } = map(golds);
		const gd = goldDiffAt15(lines, snapshots, 1800);
		expect(gd.get("b-top")).toBe(-500);
		expect(gd.get("r-top")).toBe(500);
		expect(gd.get("b-jungle")).toBe(1000);
		expect(gd.get("b-mid")).toBe(0);
		expect(gd.get("r-bot")).toBe(-400);
		expect(gd.get("r-support")).toBe(400);
	});

	it("has no value when the map ends before 15:00", () => {
		const { lines, snapshots } = map(Array(10).fill(5000));
		expect(goldDiffAt15(lines, snapshots, 14 * 60 + 59).size).toBe(0);
	});

	it("has a value for a map that lasts exactly 15:00", () => {
		const { lines, snapshots } = map([
			5000, 5000, 5000, 5000, 5000, 4000, 5000, 5000, 5000, 5000,
		]);
		const gd = goldDiffAt15(lines, snapshots, 900);
		expect(gd.get("b-top")).toBe(1000);
		expect(gd.get("r-top")).toBe(-1000);
	});

	it("has no value without the minute-15 snapshot", () => {
		const { lines } = map(Array(10).fill(5000));
		expect(goldDiffAt15(lines, [], 1800).size).toBe(0);
	});

	it("is the opposite for the two players of a role, and the same with the sides swapped", async () => {
		await fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 500, max: 30_000 }), {
					minLength: 10,
					maxLength: 10,
				}),
				(golds) => {
					const blueFirst = map(golds, "blue");
					const redFirst = map(golds, "red");
					const a = goldDiffAt15(blueFirst.lines, blueFirst.snapshots, 1800);
					const b = goldDiffAt15(redFirst.lines, redFirst.snapshots, 1800);
					for (const [i, player] of blue.entries()) {
						const rival = red[i] as string;
						expect((a.get(player) ?? 0) + (a.get(rival) ?? Number.NaN)).toBe(0);
						expect(a.get(player)).toBe((golds[i] ?? 0) - (golds[i + 5] ?? 0));
						expect(b.get(player)).toBe(a.get(player));
						expect(b.get(rival)).toBe(a.get(rival));
					}
				},
			),
		);
	});
});

// Review of #1321: the lines and the snapshot come in any order, each its own,
// so a pairing by position cannot pass; only the role pairs two players.
it("pairs players by role whatever order the lines and the snapshot have", async () => {
	const players = [...blue, ...red];
	const roleOf = (player: string) =>
		ROLES.find((role) => player.endsWith(`-${role}`)) ?? "top";
	const rivalOf = (player: string) =>
		(player.startsWith("b-") ? "r-" : "b-") + roleOf(player);
	await fc.assert(
		fc.property(
			fc.array(fc.integer({ min: 500, max: 30_000 }), {
				minLength: 10,
				maxLength: 10,
			}),
			fc.shuffledSubarray(players, { minLength: 10, maxLength: 10 }),
			fc.shuffledSubarray(players, { minLength: 10, maxLength: 10 }),
			(golds, lineOrder, snapshotOrder) => {
				const gold = new Map(players.map((p, i) => [p, golds[i] ?? 0]));
				const lines = lineOrder.map((player) => ({
					player,
					role: roleOf(player),
				}));
				const snapshots = [
					{
						minute: 15,
						players: snapshotOrder.map((player) => ({
							player,
							gold: gold.get(player) ?? 0,
						})),
					},
				];
				const gd = goldDiffAt15(lines, snapshots, 1800);
				for (const player of players)
					expect(gd.get(player)).toBe(
						(gold.get(player) ?? 0) - (gold.get(rivalOf(player)) ?? 0),
					);
			},
		),
	);
});

describe("soloKillsOf", () => {
	it("counts every kill without assists, as the season does (plan 42, G2)", () => {
		const kill = (killer: string, assists: string[], soloKill?: true) => ({
			killer,
			victim: "x",
			assists,
			...(soloKill && { soloKill }),
		});
		const solo = soloKillsOf([
			{ kills: [kill("b-mid", [], true), kill("b-mid", ["b-top"])] },
			{ kills: [kill("b-mid", []), kill("r-top", [])] },
			{ kills: [] },
		]);
		expect(solo.get("b-mid")).toBe(2);
		expect(solo.get("r-top")).toBe(1);
		expect(solo.get("b-top")).toBeUndefined();
	});
});
