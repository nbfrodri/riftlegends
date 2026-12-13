import { readFile } from "node:fs/promises";
import { statSums, teamStatSums } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import {
	type PlayerStatRow,
	proStatRows,
	roleReference,
	type StatProvenance,
	serializeProStats,
	type TeamStatRow,
} from "./pro-stats.ts";
import { leagues } from "./scope.ts";
import { emptyPlayers, type Mark } from "./timeline-players.ts";
import type { GameDigest, Kill, TimelineGame } from "./timelines.ts";

// D6 to D10 of plan 42: last season's player and team stats.

type PlayerStatFile = { provenance: StatProvenance; players: PlayerStatRow[] };
type TeamStatFile = { provenance: StatProvenance; teams: TeamStatRow[] };

async function readPublishedStats() {
	const directory = new URL(
		"../../packages/core/content/real/",
		import.meta.url,
	);
	const read = async (name: string) =>
		JSON.parse(await readFile(new URL(name, directory), "utf8"));
	const playerFile: PlayerStatFile = await read("player-stats.json");
	const teamFile: TeamStatFile = await read("team-stats.json");
	const { provenance } = await read("timelines.json");
	return { playerFile, teamFile, season: provenance.season };
}

function assertPublishedStats({
	playerFile,
	teamFile,
	season,
}: Awaited<ReturnType<typeof readPublishedStats>>) {
	expect(Object.keys(playerFile).sort()).toEqual(["players", "provenance"]);
	expect(Object.keys(teamFile).sort()).toEqual(["provenance", "teams"]);
	for (const file of [playerFile, teamFile])
		expect(file.provenance).toMatchObject({
			season,
			source: "Leaguepedia",
			licence: "CC BY-SA 3.0",
		});
	const leagueIds = new Set(leagues.map(({ id }) => id));
	const { players } = playerFile;
	const { teams } = teamFile;
	expect(new Set(players.map(({ league }) => league))).toEqual(leagueIds);
	expect(new Set(teams.map(({ league }) => league))).toEqual(leagueIds);
	expect(
		new Set(
			players.map(({ league, player, role }) => `${league}/${player}/${role}`),
		).size,
	).toBe(players.length);
	expect(
		new Set(teams.map(({ league, team }) => `${league}/${team}`)).size,
	).toBe(teams.length);
	for (const { league, player, role, ...sums } of players) {
		expect(statSums.parse(sums).games).toBeGreaterThan(0);
		if (league === "LPL") {
			expect(sums.csGames).toBeGreaterThan(0);
			expect(sums.detailedGames).toBe(0);
			expect(sums.wardGames).toBe(0);
		}
	}
	for (const { league, team, ...sums } of teams) {
		expect(teamStatSums.parse(sums).games).toBeGreaterThan(0);
		if (league === "LPL") {
			expect(sums.dragonGames).toBe(sums.games);
			expect(sums.detailedGames).toBe(0);
		}
	}
}

test("the published season files contain only aggregate rows for all six leagues (D6–D9)", async () => {
	assertPublishedStats(await readPublishedStats());
});

test("D8: the player stats guard rejects extra keys in rows and at the root", async () => {
	const stats = await readPublishedStats();
	const { playerFile } = stats;
	const perGame = [{ id: "LCK-1" }];
	const players = playerFile.players.map((row) => ({ ...row, perGame }));
	expect(() =>
		assertPublishedStats({
			...stats,
			playerFile: { ...playerFile, players },
		}),
	).toThrow();
	const withExtraRootKey = { ...playerFile, perGame };
	expect(() =>
		assertPublishedStats({ ...stats, playerFile: withExtraRootKey }),
	).toThrow();
});

test("D8: the team stats guard rejects extra keys in rows and at the root", async () => {
	const stats = await readPublishedStats();
	const { teamFile } = stats;
	const perGame = [{ id: "LCK-1" }];
	const teams = teamFile.teams.map((row) => ({ ...row, perGame }));
	expect(() =>
		assertPublishedStats({
			...stats,
			teamFile: { ...teamFile, teams },
		}),
	).toThrow();
	const withExtraRootKey = { ...teamFile, perGame };
	expect(() =>
		assertPublishedStats({ ...stats, teamFile: withExtraRootKey }),
	).toThrow();
});

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
/** Alpha (blue) and Beta (red), one player per role; Alpha's mid kills more. */
const lines = roles.flatMap((role) => [
	line(`A-${role}`, {
		role,
		team: "Alpha",
		...(role === "mid" ? { kills: 6, gold: 12_000 } : {}),
	}),
	line(`B-${role}`, { role, team: "Beta" }),
]);

/** Game `id`, Alpha against Beta, with each side's dragons if given. */
function played(id: string, winner: string, dragons?: [number, number]) {
	const result = { ...game(0, lines, winner), id };
	if (dragons)
		result.teams = [
			{ ...result.teams[0], dragons: dragons[0] },
			{ ...result.teams[1], dragons: dragons[1] },
		];
	return result;
}

const pids = Array.from({ length: 10 }, (_, index) => index + 1);
const digest = (fields: Partial<GameDigest> = {}) =>
	emptyDigest({ end: 1800, ...fields });
/** A kill at `second` of `victim` by `killer` with `assists`; where does not matter here. */
const kill = (
	second: number,
	victim: number,
	killer: number,
	assists: number[] = [],
): Kill => [second, victim, killer, assists, 7400, 7400, 0];
/** Participant `pid` makes `pid` solo kills, all after the first blood of the fixtures. */
const soloKills = pids.flatMap((pid) =>
	Array.from({ length: pid }, (_, index) =>
		kill(1000 + 20 * pid + index, pid <= 5 ? 6 : 1, pid),
	),
);

/** Game LCK-1 has a timeline; LCK-2 has none. */
const timelineDigest = digest({
	// Red mid (participant 8) dies first: blue's first blood, by blue's mid
	// with blue's jungler; then blue's mid kills red's ADC alone.
	deaths: [
		[200, 8],
		[400, 9],
	],
	kills: [kill(200, 8, 3, [2]), kill(400, 9, 3)],
	objectives: [
		[600, "dragon", 200],
		[700, "tower", 100],
		[900, "herald", 100],
		[1500, "baron", 100],
		[1600, "dragon", 100],
	],
	players: {
		...emptyPlayers(),
		at10: pids.map((pid): Mark => [3000 + 10 * pid, 80 + pid, 4000 + pid]),
		damageTaken: pids.map((pid) => 10_000 * pid),
		wards: pids.map((pid) => (pid === 3 ? [10, 4, 2] : [0, 0, 0])),
		// Every line of the fixture has 220 CS: each side is in role order.
		csEnd: pids.map(() => 220),
	},
});
const timelines: TimelineGame[] = [
	{ id: "LCK-1", league: "LCK", digest: timelineDigest },
];
const lck = snapshot([
	played("LCK-1", "Alpha", [3, 1]),
	played("LCK-2", "Beta"),
]);

const zeroTimeline = {
	detailedGames: 0,
	detailedSeconds: 0,
	damageTaken: 0,
	teamDamageTaken: 0,
	soloKills: 0,
	firstBloodKills: 0,
	firstBloodAssists: 0,
	wardGames: 0,
	wardSeconds: 0,
	wardsPlaced: 0,
	wardsCleared: 0,
	controlWards: 0,
	games10: 0,
	goldDiff10: 0,
	csDiff10: 0,
	xpDiff10: 0,
	games15: 0,
	goldDiff15: 0,
	csDiff15: 0,
	xpDiff15: 0,
};
/** Alpha's mid over both games: the scoreboard lines of the fixture. */
const basicMid = {
	games: 2,
	wins: 1,
	seconds: 3600,
	kills: 12,
	deaths: 4,
	assists: 8,
	gold: 24_000,
	damage: 38_000,
	vision: 40,
	teamKills: 44,
	teamDeaths: 20,
	teamGold: 112_000,
	teamDamage: 190_000,
	csGames: 2,
	csSeconds: 3600,
	cs: 440,
};

test("D6: a player's sums add up the scoreboard lines and the timeline of each game", () => {
	const { players } = proStatRows(timelines, [lck]);
	expect(players.find((row) => row.player === "A-mid")).toEqual({
		league: "LCK",
		player: "A-mid",
		role: "mid",
		...basicMid,
		...zeroTimeline,
		detailedGames: 1,
		detailedSeconds: 1800,
		damageTaken: 30_000,
		teamDamageTaken: 150_000,
		soloKills: 1,
		firstBloodKills: 1,
		// A pro timeline always records the wards.
		wardGames: 1,
		wardSeconds: 1800,
		wardsPlaced: 10,
		wardsCleared: 4,
		controlWards: 2,
		// Against red mid, participant 8.
		games10: 1,
		goldDiff10: -50,
		csDiff10: -5,
		xpDiff10: -5,
	});
	const jungle = players.find((row) => row.player === "A-jungle");
	expect([jungle?.firstBloodAssists, jungle?.firstBloodKills]).toEqual([1, 0]);
	const redMid = players.find((row) => row.player === "B-mid");
	expect([redMid?.goldDiff10, redMid?.wins]).toEqual([50, 1]);
});

test("D6: a timeline without a player's wards adds no ward sample for them", () => {
	// Only the first two participants have wards; blue's mid is the third.
	const noWards: GameDigest = {
		...timelineDigest,
		players: {
			...timelineDigest.players,
			wards: timelineDigest.players.wards.slice(0, 2),
		},
	};
	const { players } = proStatRows(
		[{ id: "LCK-1", league: "LCK", digest: noWards }],
		[lck],
	);
	expect(players.find((row) => row.player === "A-mid")).toMatchObject({
		detailedGames: 1,
		wardGames: 0,
		wardSeconds: 0,
	});
	expect(players.find((row) => row.player === "A-jungle")).toMatchObject({
		wardGames: 1,
		wardSeconds: 1800,
	});
});

test("D6: a player with games in two leagues has a row in each", () => {
	const lec = snapshot([played("LEC-1", "Alpha")], "LEC");
	const { players } = proStatRows(timelines, [lck, lec]);
	expect(
		players
			.filter((row) => row.player === "A-mid")
			.map((row) => [row.league, row.games]),
	).toEqual([
		["LCK", 2],
		["LEC", 1],
	]);
});

test("D6: rows are sorted by league, role and player, ten per league here", () => {
	const { players } = proStatRows(timelines, [lck]);
	expect(players.map((row) => row.player).slice(0, 4)).toEqual([
		"A-top",
		"B-top",
		"A-jungle",
		"B-jungle",
	]);
	expect(players).toHaveLength(10);
});

test("D7: LPL has the basic stats and CS, and its timeline counters are 0", () => {
	const lpl = snapshot(
		[played("LPL-1", "Alpha"), played("LPL-2", "Beta")],
		"LPL",
	);
	const { players } = proStatRows([], [lpl]);
	expect(players.find((row) => row.player === "A-mid")).toEqual({
		league: "LPL",
		player: "A-mid",
		role: "mid",
		...basicMid,
		...zeroTimeline,
	});
});

test("D8: the files keep no game ids, dates or rows per game", () => {
	const provenance: StatProvenance = {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	};
	const { players, teams } = proStatRows(timelines, [lck]);
	const text = [
		serializeProStats({ provenance, players }),
		serializeProStats({ provenance, teams }),
	].join("");
	expect(text).not.toMatch(/LCK-1|LCK-2|2026-09-01|finals/);
	const keys = new Set(
		players.map((row) => `${row.league}/${row.player}/${row.role}`),
	);
	expect(keys.size).toBe(players.length);
	expect(new Set(teams.map((row) => `${row.league}/${row.team}`)).size).toBe(
		teams.length,
	);
	// One line per row, deterministic.
	expect(serializeProStats({ provenance, players })).toBe(
		serializeProStats({ provenance, players }),
	);
	expect(serializeProStats({ provenance, players }).split("\n")).toHaveLength(
		players.length + 6,
	);
});

test("D9: each team's firsts come from the timeline and its dragons from the scoreboard", () => {
	const { teams } = proStatRows(timelines, [lck]);
	const base = {
		league: "LCK",
		games: 2,
		wins: 1,
		seconds: 3600,
		dragonGames: 1,
		detailedGames: 1,
	};
	expect(teams).toEqual([
		{
			...base,
			team: "Alpha",
			firstBloods: 1,
			firstTowers: 1,
			firstDragons: 0,
			heralds: 1,
			firstBarons: 1,
			dragons: 3,
			dragonsAgainst: 1,
		},
		{
			...base,
			team: "Beta",
			firstBloods: 0,
			firstTowers: 0,
			firstDragons: 1,
			heralds: 0,
			firstBarons: 0,
			dragons: 1,
			dragonsAgainst: 3,
		},
	]);
});

test("D9: LPL teams have their dragons without a timeline", () => {
	const lpl = snapshot([played("LPL-1", "Alpha", [4, 2])], "LPL");
	const alpha = proStatRows([], [lpl]).teams.find(
		(row) => row.team === "Alpha",
	);
	expect(alpha).toMatchObject({
		dragonGames: 1,
		dragons: 4,
		dragonsAgainst: 2,
		detailedGames: 0,
		firstTowers: 0,
	});
});

test("D10: the pro ward split per vision point and the GD@15 spread, per role", () => {
	const at15 = (blueMid: number): Mark[] =>
		pids.map((pid) => [pid === 3 ? blueMid : 5000, 100, 6000]);
	const games: TimelineGame[] = [
		timelines[0] as TimelineGame,
		{
			id: "LCK-2",
			league: "LCK",
			digest: digest({
				players: {
					...emptyPlayers(),
					at15: at15(5600),
					csEnd: pids.map(() => 220),
				},
			}),
		},
	];
	const reference = roleReference(games, [lck]);
	// Mid: 10 wards placed, 4 cleared and 2 control wards over 2 games of
	// each mid (20 vision each, so 80 vision points).
	expect(reference.mid).toEqual({
		games: 4,
		wardsPlacedBp: 1250,
		wardsClearedBp: 500,
		controlWardsBp: 250,
		// Both mids of the game with a 15:00 mark: +600 and −600.
		gd15: { games: 2, p10: -600, p50: -600, p90: 600 },
	});
	expect(reference.top.wardsPlacedBp).toBe(0);
	expect(reference.top.gd15).toEqual({ games: 2, p10: 0, p50: 0, p90: 0 });
});

test("D10: ward rates only use vision from players with ward counts", () => {
	const partialWards: GameDigest = {
		...timelineDigest,
		players: {
			...timelineDigest.players,
			// Blue's mid has ward counts, while red's mid (participant 8) does not.
			wards: timelineDigest.players.wards.slice(0, 7),
		},
	};
	const reference = roleReference(
		[{ id: "LCK-1", league: "LCK", digest: partialWards }],
		[lck],
	);
	expect(reference.mid).toMatchObject({
		games: 1,
		wardsPlacedBp: 5000,
		wardsClearedBp: 2000,
		controlWardsBp: 1000,
	});
	// Both tops have a recorded zero, which still counts as a sample.
	expect(reference.top.games).toBe(2);
});

// Review of #1344.

/** Distinct CS per role, so a side's order can be told from its CS. */
const csOf = { top: 250, jungle: 180, mid: 270, bot: 320, support: 40 };
const distinct = roles.flatMap((role) => [
	line(`A-${role}`, { role, team: "Alpha", cs: csOf[role] }),
	line(`B-${role}`, { role, team: "Beta", cs: csOf[role] }),
]);
const inOrder = roles.map((role) => csOf[role]);
/** One LCK game with `distinct` lines and a timeline with `csEnd` and solo kills by participant. */
function checked(
	csEnd: number[] | null,
	extra: Partial<GameDigest["players"]> = {},
) {
	const snap = snapshot([{ ...game(0, distinct), id: "G" }]);
	const games: TimelineGame[] = [
		{
			id: "G",
			league: "LCK",
			digest: digest({
				kills: soloKills,
				players: {
					...emptyPlayers(),
					csEnd,
					at10: pids.map((pid): Mark => [1000 * pid, 0, 0]),
					...extra,
				},
			}),
		},
	];
	return proStatRows(games, [snap]);
}
const of = (rows: ReturnType<typeof proStatRows>, player: string) =>
	rows.players.find((row) => row.player === player);

test("I2: a side in role order keeps its participants", () => {
	const rows = checked([...inOrder, ...inOrder]);
	expect(of(rows, "B-bot")?.soloKills).toBe(9);
	expect(rows.oddities).toEqual({ remapped: 0, dropped: 0 });
});

test("I2: a side out of role order is re-mapped by CS", () => {
	// Red's bot and support swapped places: participant 9 has 40 CS.
	const rows = checked([...inOrder, 250, 180, 270, 40, 320]);
	expect(of(rows, "B-bot")?.soloKills).toBe(10);
	expect(of(rows, "B-support")?.soloKills).toBe(9);
	// The lane rival follows the map: blue bot (4) against participant 10.
	expect(of(rows, "A-bot")?.goldDiff10).toBe(4000 - 10_000);
	expect(rows.oddities).toEqual({ remapped: 1, dropped: 0 });
});

test("I2: a side that CS cannot place loses its timeline detail, and its rivals their lane marks", () => {
	// Red's numbers fit no line: its detail is dropped.
	const rows = checked([...inOrder, 1, 2, 3, 4, 5]);
	expect(of(rows, "B-mid")).toMatchObject({ detailedGames: 0, soloKills: 0 });
	expect(of(rows, "B-mid")?.csGames).toBe(1);
	expect(of(rows, "A-mid")).toMatchObject({
		detailedGames: 1,
		soloKills: 3,
		games10: 0,
	});
	expect(rows.oddities).toEqual({ remapped: 0, dropped: 1 });
});

test("I2: two lines with the same CS out of order are ambiguous: dropped", () => {
	const snap = snapshot([
		{
			...game(0, [
				...distinct.filter((entry) => entry.team === "Alpha"),
				...distinct
					.filter((entry) => entry.team === "Beta")
					.map((entry) => ({
						...entry,
						cs: entry.role === "top" || entry.role === "mid" ? 200 : entry.cs,
					})),
			]),
			id: "G",
		},
	]);
	// Red top and mid both have 200 CS, and red's order differs from the roles.
	const rows = proStatRows(
		[
			{
				id: "G",
				league: "LCK",
				digest: digest({
					players: {
						...emptyPlayers(),
						csEnd: [...inOrder, 200, 180, 200, 40, 320],
					},
				}),
			},
		],
		[snap],
	);
	expect(rows.oddities).toEqual({ remapped: 0, dropped: 1 });
});

test("I2: without the final CS no side can be checked: both are dropped", () => {
	const rows = checked(null);
	expect(rows.players.every((row) => row.detailedGames === 0)).toBe(true);
	expect(rows.oddities).toEqual({ remapped: 0, dropped: 2 });
});

test("I3: the 15:00 mark only counts with the 10:00 mark", () => {
	const rows = checked([...inOrder, ...inOrder], {
		at10: null,
		at15: pids.map((): Mark => [5000, 100, 6000]),
	});
	expect(of(rows, "A-top")).toMatchObject({ games10: 0, games15: 0 });
});

test("I3: every row keeps the invariants of StatSums and TeamStatSums", () => {
	const lpl = snapshot([played("LPL-1", "Alpha", [4, 2])], "LPL");
	const results = [
		proStatRows(timelines, [lck, lpl]),
		checked([...inOrder, 250, 180, 270, 40, 320]),
		checked([...inOrder, 1, 2, 3, 4, 5]),
		checked(null),
		checked([...inOrder, ...inOrder], {
			at10: null,
			at15: pids.map((): Mark => [5000, 100, 6000]),
		}),
	];
	for (const { players, teams } of results) {
		for (const { league, player, role, ...sums } of players)
			expect(statSums.safeParse(sums).error).toBeUndefined();
		for (const { league, team, ...sums } of teams)
			expect(teamStatSums.safeParse(sums).error).toBeUndefined();
	}
});

test("S1: an execution is no first blood, for the team or its players", () => {
	const executed = digest({
		...timelineDigest,
		deaths: [[200, 8]],
		kills: [kill(200, 8, 0, [2])],
	});
	const rows = proStatRows(
		[{ id: "LCK-1", league: "LCK", digest: executed }],
		[lck],
	);
	expect(rows.teams.map((row) => row.firstBloods)).toEqual([0, 0]);
	expect(rows.players.every((row) => row.firstBloodAssists === 0)).toBe(true);
});

test("S1: a first death without a position leaves the game without first blood", () => {
	// Red's top (participant 6) dies first where the timeline has no position,
	// so `kills` starts with the second death.
	const unplaced = digest({
		...timelineDigest,
		deaths: [
			[150, 6],
			[200, 8],
		],
		kills: [kill(200, 8, 3, [2])],
	});
	const rows = proStatRows(
		[{ id: "LCK-1", league: "LCK", digest: unplaced }],
		[lck],
	);
	expect(rows.teams.map((row) => row.firstBloods)).toEqual([0, 0]);
	expect(
		rows.players.some(
			(row) => row.firstBloodKills > 0 || row.firstBloodAssists > 0,
		),
	).toBe(false);
});

test("D4: solo kills are the digest's kills without assistants; the first kill is the first blood", () => {
	const fights = digest({
		...timelineDigest,
		deaths: [
			[300, 8],
			[400, 1],
			[500, 2],
			[600, 3],
			[700, 4],
		],
		kills: [
			kill(300, 8, 3, [1, 2]),
			kill(400, 1, 6),
			kill(500, 2, 6),
			kill(600, 3, 9, [10]),
			// An execution is nobody's solo kill.
			kill(700, 4, 0),
		],
	});
	const rows = proStatRows(
		[{ id: "LCK-1", league: "LCK", digest: fights }],
		[lck],
	);
	const sums = (player: string) => {
		const row = rows.players.find((entry) => entry.player === player);
		return [row?.soloKills, row?.firstBloodKills, row?.firstBloodAssists];
	};
	expect(sums("B-top")).toEqual([2, 0, 0]);
	expect(sums("A-mid")).toEqual([0, 1, 0]);
	expect(sums("A-top")).toEqual([0, 0, 1]);
	expect(sums("A-jungle")).toEqual([0, 0, 1]);
	expect(sums("B-bot")).toEqual([0, 0, 0]);
});

test("S1: the team's first blood is the side of the killer", () => {
	const rows = proStatRows(timelines, [lck]);
	expect(rows.teams.map((row) => [row.team, row.firstBloods])).toEqual([
		["Alpha", 1],
		["Beta", 0],
	]);
});

test("S3: the team totals count every line of the team, also one without a role", () => {
	const extra = line("A-sub", { team: "Alpha", kills: 5, gold: 1000 });
	delete extra.role;
	const snap = snapshot([{ ...game(0, [...lines, extra]), id: "G" }]);
	const mid = proStatRows([], [snap]).players.find(
		(row) => row.player === "A-mid",
	);
	expect([mid?.teamKills, mid?.teamGold]).toEqual([27, 57_000]);
});
