import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import {
	type LanePressureFile,
	lanePressureRows,
	parseLanePressure,
	serializeLanePressure,
} from "./lane-pressure.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, TimelineGame } from "./timelines.ts";

// N20 of plan 34: lane pressure measured from the timelines.

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
/** Alpha (blue) and Beta (red) with one player per role: `A-top`, `B-mid`... */
const lines = roles.flatMap((role) => [
	line(`A-${role}`, { role, team: "Alpha" }),
	line(`B-${role}`, { role, team: "Beta" }),
]);
const source = snapshot(
	Array.from({ length: 30 }, (_, index) => game(index, lines)),
);

const digest = (
	gold14: number[] | null,
	plates: GameDigest["plates"] = [],
): GameDigest => ({
	end: 1800,
	winner: 100,
	deaths: [],
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14,
	plates,
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});
const even = Array.from({ length: 10 }, () => 5000);
/** Gold at 14 with `blue[i]` for participant i + 1 and `red[i]` for i + 6. */
const gold = (blue: number[], red: number[]) => [...blue, ...red];
const timeline = (index: number, data: GameDigest): TimelineGame => ({
	id: String(index),
	league: "LCK",
	digest: data,
});
const bpOf = (rows: ReturnType<typeof lanePressureRows>, player: string) =>
	rows.find((row) => row.player === player)?.bp;

test("the laner ahead in gold and plates gets the higher percentile of the role and league", () => {
	const rows = lanePressureRows(
		[
			timeline(
				0,
				digest(gold([5000, 5000, 5600, 5000, 5000], even.slice(5)), [
					["mid", 100, 600],
					["mid", 100, 600],
				]),
			),
		],
		[source],
	);
	// One game against one peer: rank 0.75, pulled towards 0.5 with 12 games.
	expect(bpOf(rows, "A-mid")).toBe(5192);
	expect(bpOf(rows, "B-mid")).toBe(4808);
	expect(bpOf(rows, "A-top")).toBe(5000);
});

test("gold at 14 weighs 0.6 and plates 0.4", () => {
	// Top X is 500 gold ahead every game, but Y's team takes two top plates.
	const games = Array.from({ length: 12 }, (_, index) =>
		timeline(
			index,
			digest(gold([5500, 5000, 5000, 5000, 5000], even.slice(5)), [
				["top", 200, 600],
				["top", 200, 600],
			]),
		),
	);
	const rows = lanePressureRows(games, [source]);
	// Gold 0.625 and plates 0.375 after 12 games: 0.6 x 0.625 + 0.4 x 0.375.
	expect(bpOf(rows, "A-top")).toBe(5250);
	expect(bpOf(rows, "B-top")).toBe(4750);
	expect(rows.find((row) => row.player === "A-top")?.games).toBe(12);
});

test("bot and support share the bot plates and the jungler counts every lane", () => {
	const rows = lanePressureRows(
		[
			timeline(
				0,
				digest(even, [
					["top", 100, 600],
					["top", 100, 600],
				]),
			),
		],
		[source],
	);
	expect(bpOf(rows, "A-top")).toBeGreaterThan(5000);
	expect(bpOf(rows, "A-jungle")).toBeGreaterThan(5000);
	for (const role of ["mid", "bot", "support"])
		expect(bpOf(rows, `A-${role}`), role).toBe(5000);
	const bot = lanePressureRows(
		[timeline(0, digest(even, [["bot", 200, 600]]))],
		[source],
	);
	expect(bpOf(bot, "B-bot")).toBe(bpOf(bot, "B-support"));
	expect(bpOf(bot, "B-support")).toBeGreaterThan(5000);
});

test("games without the 14:00 frame or outside the snapshot are skipped", () => {
	const rows = lanePressureRows(
		[
			timeline(0, digest(null, [["mid", 100, 600]])),
			{ ...timeline(99, digest(even)), id: "unknown game" },
		],
		[source],
	);
	expect(rows).toEqual([]);
});

test("only the attribute is published: no game, gold or plate figure", () => {
	const games = [
		timeline(1, digest(gold([5000, 5100, 5300, 4900, 5000], even.slice(5)))),
		timeline(0, digest(even, [["bot", 100, 600]])),
	];
	const rows = lanePressureRows(games, [source]);
	expect(rows).toHaveLength(10);
	for (const row of rows)
		expect(Object.keys(row).sort()).toEqual([
			"bp",
			"games",
			"league",
			"player",
			"role",
		]);
	// Same rows whatever the order of the games, sorted by league, role and player.
	expect(lanePressureRows([...games].reverse(), [source])).toEqual(rows);
	expect(rows.map(({ role, player }) => `${role} ${player}`)).toEqual(
		roles.flatMap((role) => [`${role} A-${role}`, `${role} B-${role}`]),
	);
});

const file = (): LanePressureFile => ({
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	players: lanePressureRows(
		[timeline(0, digest(even, [["mid", 100, 600]]))],
		[source],
	),
});

test("the file has one line per player, reads back and rejects anything else", () => {
	const text = serializeLanePressure(file());
	expect(serializeLanePressure(file())).toBe(text);
	expect(text.endsWith("\n")).toBe(true);
	expect(
		text.split("\n").filter((row) => row.includes('"player"')),
	).toHaveLength(10);
	expect(parseLanePressure(text)).toEqual(file());
	const body = JSON.parse(text);
	const withRow = (row: object) =>
		JSON.stringify({ ...body, players: [{ ...body.players[0], ...row }] });
	expect(() => parseLanePressure(withRow({ gold14: 5600 }))).toThrow();
	expect(() => parseLanePressure(withRow({ bp: 10_001 }))).toThrow();
	expect(() => parseLanePressure(withRow({ role: "coach" }))).toThrow();
	expect(() =>
		parseLanePressure(JSON.stringify({ ...body, games: [] })),
	).toThrow();
});

test("the real file in the repo covers the five leagues with timelines, never LPL", async () => {
	const text = await readFile(
		new URL(
			"../../packages/core/content/real/lane-pressure.json",
			import.meta.url,
		),
		"utf8",
	);
	const { players } = parseLanePressure(text);
	expect([...new Set(players.map(({ league }) => league))].sort()).toEqual([
		"CBLOL",
		"LCK",
		"LCP",
		"LCS",
		"LEC",
	]);
	expect(text).not.toMatch(/puuid|LOLTMNT|V5 data|gold14/);
});
