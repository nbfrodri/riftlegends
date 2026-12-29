import { expect, test } from "vitest";
import {
	natureTimelineRows,
	parseNatureTimelines,
	serializeNatureTimelines,
} from "./nature-timelines.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, TimelineGame } from "./timelines.ts";

// Plan 40 §3: the 14:00 terms of the natures, from the Riot timelines.

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
type Line = Parameters<typeof line>[1];

/** Alpha (blue, participants 1-5) and Beta (red, 6-10), one per role. */
const lines = (changes: Record<string, Line> = {}) =>
	roles.flatMap((role) =>
		(["A", "B"] as const).map((side) =>
			line(`${side}-${role}`, {
				role,
				team: side === "A" ? "Alpha" : "Beta",
				deaths: 2,
				...changes[`${side}-${role}`],
			}),
		),
	);

const digest = (
	gold14: number[] | null,
	deaths: [number, number][] = [],
): GameDigest => ({
	end: 1800,
	winner: 100,
	deaths,
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});
const even = Array.from({ length: 10 }, () => 5000);
const timeline = (index: number, data: GameDigest): TimelineGame => ({
	id: String(index),
	league: "LCK",
	digest: data,
});
const rowOf = (rows: ReturnType<typeof natureTimelineRows>, player: string) =>
	rows.find((row) => row.player === player);

test("a bigger share of the team's gold at 14:00 leans positive (P1)", () => {
	const gold = even.map((value, i) =>
		i === 2 ? 6000 : i === 7 ? 4000 : value,
	);
	const source = snapshot([0, 1, 2].map((i) => game(i, lines())));
	const rows = natureTimelineRows(
		[0, 1, 2].map((i) => timeline(i, digest(gold))),
		[source],
	);
	expect(rowOf(rows, "A-mid")?.gold14Lean).toBeGreaterThan(0);
	expect(rowOf(rows, "B-mid")?.gold14Lean).toBeLessThan(0);
	expect(rowOf(rows, "A-mid")?.games).toBe(3);
});

test("counts the deaths before 14:00, in hundredths over the role's mean", () => {
	const deaths: [number, number][] = [
		[300, 2],
		[700, 2],
		[900, 2],
	];
	const source = snapshot([0, 1, 2].map((i) => game(i, lines())));
	const rows = natureTimelineRows(
		[0, 1, 2].map((i) => timeline(i, digest(even, deaths))),
		[source],
	);
	expect(rowOf(rows, "A-jungle")?.earlyDeathLean).toBe(100);
	expect(rowOf(rows, "B-jungle")?.earlyDeathLean).toBe(-100);
});

test("keeps the death share of the games behind the lane opponent at 14:00 (P3)", () => {
	const gold = even.map((value, i) => (i === 0 ? 4000 : value));
	const source = snapshot(
		[0, 1, 2, 3].map((i) => game(i, lines({ "A-top": { deaths: 0 } }))),
	);
	const rows = natureTimelineRows(
		[0, 1, 2, 3].map((i) => timeline(i, digest(gold))),
		[source],
	);
	expect(rowOf(rows, "A-top")).toMatchObject({ behindGames: 4 });
	expect(rowOf(rows, "A-top")?.behindDeathLean).toBeLessThan(0);
	expect(rowOf(rows, "B-top")).toMatchObject({ behindGames: 0 });
	expect(rowOf(rows, "B-top")).not.toHaveProperty("behindDeathLean");
});

test("skips games without a 14:00 frame or outside the snapshot", () => {
	const source = snapshot([0, 1, 2].map((i) => game(i, lines())));
	const rows = natureTimelineRows(
		[
			timeline(0, digest(null)),
			{ ...timeline(1, digest(even)), id: "unknown game" },
		],
		[source],
	);
	expect(rows).toEqual([]);
});

test("publishes only per-player aggregates and reads back what it wrote (P5)", () => {
	const source = snapshot([0, 1, 2].map((i) => game(i, lines())));
	const games = [0, 1, 2].map((i) => timeline(i, digest(even, [[100, 1]])));
	const players = natureTimelineRows(games, [source]);
	const file = {
		provenance: {
			source: "Leaguepedia" as const,
			domain: "lol.fandom.com" as const,
			licence: "CC BY-SA 3.0",
			attribution: "Leaguepedia",
			season: 2026,
		},
		players,
	};
	const text = serializeNatureTimelines(file);
	const replay = natureTimelineRows(games.reverse(), [source]);
	expect(serializeNatureTimelines({ ...file, players: replay })).toBe(text);
	expect(parseNatureTimelines(text)).toEqual(file);
	expect(() =>
		parseNatureTimelines(text.replace('"earlyKills":0', '"earlyKills":1')),
	).toThrow(/Invalid nature timelines row/);
	for (const row of players)
		expect(Object.keys(row).sort()).toEqual(
			expect.arrayContaining(["behindGames", "games", "player", "role"]),
		);
	expect(text).not.toMatch(/"game"|"id"|"gold14"/);
});

test("totals early kills, assists and team kills by role, excluding executions and 14:00", () => {
	const data = digest(even);
	data.kills = [
		[100, 8, 2, [1, 5], 0, 0, 0],
		[300, 3, 0, [], 0, 0, 0],
		[839, 2, 8, [10], 0, 0, 0],
		[840, 6, 2, [1], 0, 0, 0],
	];
	const source = snapshot([0, 1].map((i) => game(i, lines())));
	const games = [1, 0].map((i) => timeline(i, data));
	const rows = natureTimelineRows(games, [source]);
	expect(rowOf(rows, "A-jungle")).toMatchObject({
		earlyKills: 2,
		earlyAssists: 0,
		earlyTeamKills: 2,
	});
	expect(rowOf(rows, "B-support")).toMatchObject({
		earlyKills: 0,
		earlyAssists: 2,
		earlyTeamKills: 2,
	});
	expect(rowOf(rows, "A-top")?.earlyAssists).toBe(2);
	expect(rowOf(rows, "A-support")?.earlyAssists).toBe(2);
	expect(rows).toEqual(natureTimelineRows(games.reverse(), [source]));
});
