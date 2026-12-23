import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { expect, test } from "vitest";
import { academies } from "./academies.ts";
import { bridgePairs, bridgeSection } from "./bridge-players.ts";
import { leagueMemberExceptions, leagueTeamIds } from "./league-members.ts";
import {
	divisionPoints,
	median,
	minBridgePlayers,
	nearestPoints,
} from "./league-points.ts";
import { leagueRating } from "./league-strength.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";
import { secondDivisions } from "./scope.ts";
import {
	buildSecondDivisionContent,
	commonSeason,
	secondDivisionPoints,
} from "./second-division-content.ts";

// Plan 53, D5–D9: the content of the second divisions, from their snapshots.

const games = () =>
	Array.from({ length: 12 }, (_, i) =>
		game(i, [
			line("Starter", { cs: 300 }),
			line("Beta-bot-real", { team: "Beta", cs: 200 }),
		]),
	);

function withoutSupport() {
	const source = snapshot(games(), "LCK CL");
	source.seasonPlayers = source.seasonPlayers.filter(
		(row) => !(row.team === "Alpha" && row.role === "support"),
	);
	return source;
}

const top = {
	teams: [{ id: "Top", seed: 1 }],
	players: [{ handle: "starter" }],
};
const points = new Map([["LCK CL", 0]]);

test("D5 every second division has a seeding prior below its top league", () => {
	for (const { id, top: league } of secondDivisions) {
		if (id === "LDL") continue;
		expect(leagueRating[id], id).toBeLessThan(leagueRating[league] ?? 0);
	}
});

test("D5 league points: the integer whose value is nearest the target, the lower on a tie", () => {
	expect(nearestPoints((p) => 1.3 * p, 2)).toBe(2);
	expect(nearestPoints((p) => 1.3 * p, -5)).toBe(-4);
	expect(nearestPoints((p) => 2 * p, 1)).toBe(0);
	expect(nearestPoints((p) => 2 * p, 1000)).toBe(20);
	expect(nearestPoints((p) => 2 * p, -1000)).toBe(-30);
});

test("a second division keeps a team with an empty role: it is not played yet", () => {
	const { players, teams } = buildSecondDivisionContent(
		[withoutSupport()],
		top,
		points,
	);
	const alpha = players.filter((p) => p.team === "Alpha");
	expect(alpha.map((p) => p.role).sort()).toEqual([
		"bot",
		"bot",
		"bot",
		"jungle",
		"mid",
		"top",
	]);
	expect(alpha.filter((p) => p.leader)).toHaveLength(1);
	const chemistry = teams.find((t) => t.id === "Alpha")?.chemistry ?? [];
	expect(chemistry.map(({ a, b }) => [a, b].sort().join("+"))).toEqual([
		"Alpha-jungle-real+Alpha-top-real",
		"Alpha-jungle-real+Alpha-mid-real",
	]);
});

test("D8 second-division teams are seeded after every top team, by rating", () => {
	const { teams } = buildSecondDivisionContent(
		[withoutSupport()],
		{
			...top,
			teams: [
				{ id: "Top", seed: 2 },
				{ id: "Other", seed: 1 },
			],
		},
		points,
	);
	// Alpha won every game.
	expect(teams.map(({ id, seed }) => [id, seed])).toEqual([
		["Alpha", 3],
		["Beta", 4],
	]);
});

test("D11 a handle taken in a top league gets the team appended", () => {
	const { players } = buildSecondDivisionContent(
		[withoutSupport()],
		top,
		points,
	);
	expect(players.find((p) => p.id === "Starter")?.handle).toBe("Starter.AE");
});

test("a second-division player cannot reuse a top id", () => {
	expect(() =>
		buildSecondDivisionContent(
			[withoutSupport()],
			{ ...top, teams: [{ id: "Alpha", seed: 1 }] },
			points,
		),
	).toThrow(/Alpha/);
});

const club = (id: string, league: string, name = id) => ({ id, name, league });
const none = { include: [], exclude: [] };
const link = (division: string, academy: string, club: string) => ({
	division,
	academy,
	club,
});

test("D9 the name rule links an academy to the club of its region's top league", () => {
	const links = academies(
		[
			club("T1 Esports Academy", "LCK CL"),
			club("Gen.G Global Academy", "LCK CL"),
			club("Barça eSports", "LES"),
			club("paiN Gaming Academy", "CD"),
		],
		[
			club("T1", "LCK"),
			club("Gen.G", "LCK"),
			// Another region: no link.
			club("Barça", "LCK"),
			club("PaiN Gaming", "CBLOL", "paiN Gaming"),
		],
		none,
	);
	expect(links).toEqual([
		{ club: "Gen.G", academy: "Gen.G Global Academy" },
		{ club: "PaiN Gaming", academy: "paiN Gaming Academy" },
		{ club: "T1", academy: "T1 Esports Academy" },
	]);
});

test("D9 a doubtful link is not guessed: two candidates leave the club to the table", () => {
	const second = [
		club("Karmine Corp Blue", "LFL"),
		club("Karmine Corp Blue Stars", "LFL"),
		club("G2 NORD", "PRM"),
	];
	const topTeams = [club("Karmine Corp", "LEC"), club("G2 Esports", "LEC")];
	expect(academies(second, topTeams, none)).toEqual([]);
	expect(
		academies(second, topTeams, {
			include: [
				link("LFL", "Karmine Corp Blue", "Karmine Corp"),
				link("PRM", "G2 NORD", "G2 Esports"),
			],
			exclude: [],
		}),
	).toEqual([
		{ club: "G2 Esports", academy: "G2 NORD" },
		{ club: "Karmine Corp", academy: "Karmine Corp Blue" },
	]);
});

test("D9 a table link must join two known teams of one region", () => {
	const second = [club("T1 Esports Academy", "LCK CL")];
	const topTeams = [club("T1", "LCK"), club("G2 Esports", "LEC")];
	const table = (row: ReturnType<typeof link>) => ({
		include: [row],
		exclude: [],
	});
	expect(() =>
		academies(
			second,
			topTeams,
			table(link("LCK CL", "T1 Esports Academy", "G2 Esports")),
		),
	).toThrow(/region/);
	expect(() =>
		academies(second, topTeams, table(link("LCK CL", "Missing", "T1"))),
	).toThrow(/Missing/);
	expect(
		academies(second, topTeams, {
			include: [],
			exclude: ["T1 Esports Academy"],
		}),
	).toEqual([]);
});

test("D9 a table link of a division without its snapshot is left out, not an error", () => {
	const second = [club("T1 Esports Academy", "LCK CL")];
	const topTeams = [club("T1", "LCK"), club("Karmine Corp", "LEC")];
	expect(
		academies(second, topTeams, {
			include: [link("LFL", "Karmine Corp Blue", "Karmine Corp")],
			exclude: [],
		}),
	).toEqual([{ club: "T1", academy: "T1 Esports Academy" }]);
});

test("a second division of another season than the top leagues is an error", () => {
	const topLeague = { ...snapshot(games(), "LCK"), season: 2026 };
	const second = { ...snapshot(games(), "LCK CL"), season: 2025 };
	expect(commonSeason([topLeague], [{ ...second, season: 2026 }])).toBe(2026);
	expect(() => commonSeason([topLeague], [second])).toThrow(/LCK CL.*2025/);
});

function onlySubstitutes() {
	const source = snapshot(games(), "LCK CL");
	source.seasonPlayers = source.seasonPlayers
		.filter((row) => row.team === "Alpha")
		.map((row) => ({ ...row, sub: true }));
	return source;
}

test("a roster of substitutes fields the last of each role, with one leader and its chemistry", () => {
	const { players, teams } = buildSecondDivisionContent(
		[onlySubstitutes()],
		top,
		points,
	);
	const alpha = players.filter((p) => p.team === "Alpha");
	expect(alpha.filter((p) => p.leader)).toHaveLength(1);
	expect(teams.find((t) => t.id === "Alpha")?.chemistry).toHaveLength(3);
});

test("a team with nobody keeps its place, with no leader and no chemistry", () => {
	const { players, teams } = buildSecondDivisionContent(
		[onlySubstitutes()],
		top,
		points,
	);
	expect(players.filter((p) => p.team === "Beta")).toEqual([]);
	expect(teams.find((t) => t.id === "Beta")?.chemistry).toEqual([]);
});

test("every season player of a league team comes out, empty roles or not", () => {
	const sources: RealSnapshot[] = [withoutSupport(), onlySubstitutes()];
	for (const source of sources) {
		const inLeague = leagueTeamIds(source, leagueMemberExceptions);
		const { players } = buildSecondDivisionContent([source], top, points);
		expect(players.map((p) => p.id).sort()).toEqual(
			source.seasonPlayers
				.filter((p) => inLeague.has(p.team))
				.map((p) => p.id)
				.sort(),
		);
	}
});

test("D7 bridge players need 10 games in the same role in both leagues", () => {
	const lines = (league: string, player: string, role: "mid" | "top") =>
		Array.from({ length: 10 }, (_, i) =>
			game(i, [line(player, { role }), line(`${league}-other`, { role })]),
		);
	const topLeague = snapshot(
		[...lines("LCK", "Same", "mid"), ...lines("LCK", "Switch", "mid")],
		"LCK",
	);
	const second = snapshot(
		[...lines("CL", "Same", "mid"), ...lines("CL", "Switch", "top")],
		"LCK CL",
	);
	expect(bridgePairs(topLeague, second)).toEqual([
		{ player: "Same", role: "mid" },
	]);
});

test("D7 a region without bridge players says so", () => {
	const text = bridgeSection([
		{
			region: "LCK",
			players: [
				{
					player: "Bridge",
					role: "mid",
					second: "LCK CL",
					topLevel: 70,
					secondLevel: 74,
				},
			],
		},
		{ region: "LPL", players: [] },
	]);
	expect(text).toContain("Jugadores puente");
	expect(text).toMatch(/LCK.*1.*4/);
	expect(text).toMatch(/LPL.*sin jugadores puente/i);
});

test("D5 on a plateau of equal values the lowest points win", () => {
	expect(nearestPoints((p) => Math.max(30, 30 + 2 * p), 31)).toBe(-30);
	expect(nearestPoints((p) => Math.min(10, p), 50)).toBe(10);
});

test("the league points search evaluates each candidate only once, including the winner", () => {
	const evaluated: number[] = [];
	const result = divisionPoints("LFL", {
		bridgePlayers: 0,
		gapAt: () => 0,
		starterMedianAt: (points) => {
			evaluated.push(points);
			return 70 + 2 * Math.floor(points / 2);
		},
		topMedian: 75,
	});
	// Target 67 ties between 66 and 68. The first 66 is at −4.
	expect(result).toMatchObject({ points: -4, value: 66 });
	expect(evaluated).toHaveLength(new Set(evaluated).size);
});

/** The same game, counting every time its length is read to rate a line. */
function countingReads(source: ReturnType<typeof game>) {
	let reads = 0;
	const counted = {
		...source,
		get lengthSeconds() {
			reads++;
			return source.lengthSeconds;
		},
	};
	return { counted, reads: () => reads };
}

test.each([
	{ rule: "median", bridges: minBridgePlayers - 1 },
	{ rule: "bridge", bridges: minBridgePlayers },
])(
	"#1979 the $rule rule rates the games of a division a fixed number of times, not once per candidate points",
	({ rule, bridges }) => {
		const lines = Array.from({ length: bridges }, (_, i) =>
			line(`P${i}`, { role: "mid", kills: i }),
		);
		const played = Array.from({ length: 10 }, (_, i) => game(i, lines));
		const { counted, reads } = countingReads(game(10, lines));
		const topLeague = { ...snapshot(played, "LCK"), season: 2026 };
		const division = {
			...snapshot([...played, counted], "LCK CL"),
			season: 2026,
		};
		const [row] = secondDivisionPoints(
			[topLeague],
			[division],
			buildPlayerTeamContent([topLeague]),
		);
		expect(row).toMatchObject({ rule, bridgePlayers: bridges });
		// Once to pick the starters and once to rate the players of the rule.
		expect(reads()).toBe(2 * lines.length);
	},
);

test("a median of nothing is an error, never 0", () => {
	expect(() => median([])).toThrow(/empty/);
});

test("a second division with no starters gets no league points", () => {
	const topLeague = { ...snapshot(games(), "LCK"), season: 2026 };
	const empty = {
		...snapshot(games(), "LCK CL"),
		season: 2026,
		seasonPlayers: [],
	};
	const content = buildPlayerTeamContent([topLeague]);
	expect(secondDivisionPoints([topLeague], [empty], content)).toEqual([]);
});

test("every top league must share the season too", () => {
	const lck = { ...snapshot(games(), "LCK"), season: 2025 };
	const lec = { ...snapshot(games(), "LEC"), season: 2026 };
	const second = { ...snapshot(games(), "LCK CL"), season: 2026 };
	expect(() => commonSeason([lck, lec], [second])).toThrow(/LCK.*2025/);
});

test("D7 a player counts once among the bridge players, in his most played role", () => {
	const lines = (player: string, role: "mid" | "top", from = 0) =>
		Array.from({ length: 10 }, (_, i) =>
			game(from + i, [line(player, { role })]),
		);
	const players = Array.from({ length: minBridgePlayers - 2 }, (_, i) =>
		lines(`P${i}`, "mid", 100 * (i + 1)),
	).flat();
	const twoRoles = [
		...lines("Two", "mid", 1000),
		...lines("Two", "top", 2000),
		game(3000, [line("Two", { role: "top" })]),
	];
	const topLeague = snapshot([...players, ...twoRoles], "LCK");
	const second = snapshot([...players, ...twoRoles], "LCK CL");
	const pairs = bridgePairs(topLeague, second);
	expect(pairs).toHaveLength(minBridgePlayers - 1);
	expect(pairs.filter(({ player }) => player === "Two")).toEqual([
		{ player: "Two", role: "top" },
	]);
});

test("a season player without a role takes it from his roster, else it is an error", () => {
	const source = snapshot(games(), "LCK CL");
	source.seasonPlayers = [
		...source.seasonPlayers,
		{ id: "Listed", name: "Listed", team: "Alpha", sub: true },
	];
	source.rosters = source.rosters.map((roster) => ({
		...roster,
		players: [{ id: "Listed", name: "Listed", role: "mid", sub: true }],
	}));
	const { players } = buildSecondDivisionContent([source], top, points);
	expect(players.find((p) => p.id === "Listed")?.role).toBe("mid");
	source.rosters = source.rosters.map((roster) => ({ ...roster, players: [] }));
	expect(() => buildSecondDivisionContent([source], top, points)).toThrow(
		/Listed/,
	);
});
