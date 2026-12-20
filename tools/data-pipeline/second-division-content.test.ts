import { expect, test } from "vitest";
import { academies } from "./academies.ts";
import { bridgeSection } from "./bridge-players.ts";
import { leagueOffset, leagueRating } from "./league-strength.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import { secondDivisions } from "./scope.ts";
import { buildSecondDivisionContent } from "./second-division-content.ts";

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

test("D5 every second division has league points and a seeding prior below its top league", () => {
	for (const { id, top: league } of secondDivisions) {
		if (id === "LDL") continue;
		expect(leagueOffset[id], id).toBeLessThan(leagueOffset[league] ?? 0);
		expect(leagueRating[id], id).toBeLessThan(leagueRating[league] ?? 0);
	}
});

test("a second division keeps a team with an empty role: it is not played yet", () => {
	const { players, teams } = buildSecondDivisionContent(
		[withoutSupport()],
		top,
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
	const { teams } = buildSecondDivisionContent([withoutSupport()], {
		...top,
		teams: [
			{ id: "Top", seed: 2 },
			{ id: "Other", seed: 1 },
		],
	});
	// Alpha won every game.
	expect(teams.map(({ id, seed }) => [id, seed])).toEqual([
		["Alpha", 3],
		["Beta", 4],
	]);
});

test("D11 a handle taken in a top league gets the team appended", () => {
	const { players } = buildSecondDivisionContent([withoutSupport()], top);
	expect(players.find((p) => p.id === "Starter")?.handle).toBe("Starter.AE");
});

test("a second-division player cannot reuse a top id", () => {
	expect(() =>
		buildSecondDivisionContent([withoutSupport()], {
			...top,
			teams: [{ id: "Alpha", seed: 1 }],
		}),
	).toThrow(/Alpha/);
});

const club = (id: string, league: string, name = id) => ({ id, name, league });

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
		{ include: {}, exclude: [] },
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
	expect(academies(second, topTeams, { include: {}, exclude: [] })).toEqual([]);
	expect(
		academies(second, topTeams, {
			include: {
				"Karmine Corp Blue": "Karmine Corp",
				"G2 NORD": "G2 Esports",
			},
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
	const table = (include: Record<string, string>) => ({ include, exclude: [] });
	expect(() =>
		academies(second, topTeams, table({ "T1 Esports Academy": "G2 Esports" })),
	).toThrow(/region/);
	expect(() => academies(second, topTeams, table({ Missing: "T1" }))).toThrow(
		/Missing/,
	);
	expect(
		academies(second, topTeams, {
			include: {},
			exclude: ["T1 Esports Academy"],
		}),
	).toEqual([]);
});

test("D7 a region without bridge players says so", () => {
	const text = bridgeSection([
		{
			region: "LCK",
			players: [
				{
					player: "Bridge",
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
