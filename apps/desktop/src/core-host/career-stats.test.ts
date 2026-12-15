import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PreviousSeason, StatSums } from "@rift-legends/contracts";
import { loadRealContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	type Fact,
	forge,
	simulateFirstSeries,
} from "./career.fixtures";
import { createCoreHost } from "./host";

// Plan 42, E6 (H1–H3): `career.stats` and `career.leaders` from the career's
// projections, and the previous season from the career's content copy.

const { folder, host } = careerFolder();

interface Line {
	player: string;
	league: string;
	role: string;
	games: number;
	stats: Record<string, { value: number | null; percentile: number | null }>;
}
interface Stats {
	year: number | null;
	lines: Line[];
}

const zero = (games: number): StatSums => ({
	games,
	wins: 0,
	seconds: games * 1_800,
	kills: games,
	deaths: games,
	assists: games,
	gold: games * 12_000,
	damage: games * 20_000,
	vision: games * 40,
	teamKills: games * 15,
	teamDeaths: games * 12,
	teamGold: games * 55_000,
	teamDamage: games * 80_000,
	csGames: 0,
	csSeconds: 0,
	cs: 0,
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
});

const previousSeason: PreviousSeason = {
	year: 2025,
	players: [
		{ league: "LCK", player: "forge-mid", role: "mid", ...zero(20) },
		{ league: "LCK", player: "other-mid", role: "mid", ...zero(3) },
	],
	teams: [
		{
			league: "LCK",
			team: "forge",
			games: 20,
			wins: 12,
			seconds: 36_000,
			firstBloods: 10,
			firstTowers: 11,
			firstDragons: 9,
			heralds: 8,
			firstBarons: 12,
			dragons: 40,
			dragonsAgainst: 30,
			dragonGames: 20,
			detailedGames: 20,
		},
	],
};

const view = (answer: unknown) => {
	if (
		typeof answer !== "object" ||
		answer === null ||
		!("ok" in answer) ||
		!answer.ok ||
		!("view" in answer)
	)
		throw new Error(JSON.stringify(answer));
	return answer.view;
};

/** The games each player of the user's team played, from `match.ended`. */
function gamesOf(facts: Fact[]) {
	const games = new Map<string, number>();
	for (const fact of facts.filter(({ type }) => type === "match.ended"))
		for (const { team, player } of fact.players as {
			team: string;
			player: string;
		}[])
			if (team === forge.team) games.set(player, (games.get(player) ?? 0) + 1);
	return games;
}

const yearOf = (game: ReturnType<typeof client>) =>
	(game.query("career.overview", {}) as { year: number }).year;

describe("career.stats (plan 42, H1)", () => {
	it("gives each player's figures, sample and why there is no percentile yet", () => {
		const game = client(host());
		game.send("career.create", forge);
		const games = gamesOf(simulateFirstSeries(game));
		const players = [...games.keys()];
		expect(players.length).toBe(5);
		const year = yearOf(game);
		const stats = view(
			game.ask("career.stats", {
				season: year,
				players: [...players, "nobody"],
			}),
		) as Stats;
		expect(stats.year).toBe(year);
		expect(stats.lines.map(({ player }) => player).sort()).toEqual(
			[...players].sort(),
		);
		for (const line of stats.lines) {
			expect(line.games).toBe(games.get(line.player));
			expect(line.stats.gpm?.value).toBeGreaterThan(0);
			// Fewer games than the minimum: a figure, but no rank.
			expect(line.stats.gpm).toMatchObject({
				percentile: null,
				reason: "few-games",
			});
		}
	});

	it("is empty before any game, null before the career, and rejects bad params", () => {
		const game = client(host());
		game.send("career.create", forge);
		const year = yearOf(game);
		expect(
			view(game.ask("career.stats", { season: year, players: ["forge-top"] })),
		).toEqual({ year, lines: [] });
		expect(
			view(
				client(host()).ask("career.stats", {
					season: year,
					players: ["forge-top"],
				}),
			),
		).toBeNull();
		for (const params of [
			{ season: year, players: [] },
			{ season: "next", players: ["forge-top"] },
		])
			expect(game.ask("career.stats", params)).toMatchObject({
				ok: false,
				error: { code: "invalid-command" },
			});
	});
});

describe("career.leaders (plan 42, H2)", () => {
	it("is empty while nobody has the minimum of games", () => {
		const game = client(host());
		game.send("career.create", forge);
		const games = gamesOf(simulateFirstSeries(game));
		const year = yearOf(game);
		const [player] = games.keys();
		const [line] = (
			view(
				game.ask("career.stats", { season: year, players: [player] }),
			) as Stats
		).lines;
		if (!line) throw new Error("no line");
		for (const params of [
			{ season: year, league: line.league, role: line.role, view: "players" },
			{ season: year, league: line.league, view: "players" },
			{ season: year, league: line.league, view: "teams" },
		])
			expect(view(game.ask("career.leaders", params))).toMatchObject({
				year,
				lines: [],
			});
	});
});

describe("previous season in a career (plan 42, H3)", () => {
	it("comes from the career's content copy, also once reopened", () => {
		const game = client(host({ previousSeason }));
		const id = careerId(game.send("career.create", forge));
		const ask = (g: ReturnType<typeof client>) => ({
			stats: view(
				g.ask("career.stats", {
					season: "previous",
					players: ["forge-mid", "other-mid"],
				}),
			),
			players: view(
				g.ask("career.leaders", {
					season: "previous",
					league: "LCK",
					view: "players",
				}),
			),
			teams: view(
				g.ask("career.leaders", {
					season: "previous",
					league: "LCK",
					view: "teams",
				}),
			),
		});
		const answers = ask(game);
		expect(answers.stats).toMatchObject({
			year: 2025,
			lines: [
				{ player: "forge-mid", games: 20 },
				{ player: "other-mid", games: 3 },
			],
		});
		expect(answers.players).toMatchObject({
			year: 2025,
			view: "players",
			lines: [{ player: "forge-mid" }],
		});
		expect((answers.players as Stats).lines).toHaveLength(1);
		expect(answers.teams).toMatchObject({
			year: 2025,
			view: "teams",
			lines: [{ team: "forge", games: 20 }],
		});
		// The packaged content is gone: the copy answers alone.
		const reopened = client(host({ packaged: false }));
		reopened.send("career.load", { id });
		expect(ask(reopened)).toEqual(answers);
	});

	it("has no data in a career whose copy has no previous season", () => {
		const game = client(host());
		game.send("career.create", forge);
		expect(
			view(
				game.ask("career.stats", {
					season: "previous",
					players: ["forge-mid"],
				}),
			),
		).toEqual({ year: null, lines: [] });
		expect(
			view(
				game.ask("career.leaders", {
					season: "previous",
					league: "LCK",
					view: "teams",
				}),
			),
		).toEqual({ year: null, view: "teams", lines: [] });
	});
});

/**
 * Adds player rows to the projections of career `id`, through its own
 * connection, every sum not given at 0.
 */
function seed(id: string, rows: readonly Record<string, string | number>[]) {
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	try {
		const columns = db
			.prepare("SELECT name FROM pragma_table_info('projections_players')")
			.all()
			.map(({ name }) => String(name));
		const insert = db.prepare(
			`INSERT INTO projections_players (${columns.join(", ")})
			VALUES (${columns.map(() => "?").join(", ")})`,
		);
		for (const row of rows)
			insert.run(...columns.map((column) => row[column] ?? 0));
	} finally {
		db.close();
	}
}

/** `games` games of `player` in `competition` with `gold` gold, as mid. */
const midRow = (
	year: number,
	competition: string,
	player: string,
	games: number,
	gold: number,
) => ({
	year,
	competition,
	player,
	role: "mid",
	champion: "ahri",
	games,
	seconds: games * 1_800,
	gold,
	teamGold: games * 55_000,
	teamKills: games * 15,
	teamDeaths: games * 12,
	teamDamage: games * 80_000,
});

/** Six mids with 10 games, `p1` with the least gold and `p6` with the most. */
const cohort = (year: number, competition: string) =>
	[1, 2, 3, 4, 5, 6].map((n) =>
		midRow(year, competition, `p${n}`, 10, 90_000 + n * 10_000),
	);

const lineOf = (stats: Stats, league: string) => {
	const line = stats.lines.find((l) => l.league === league);
	if (!line) throw new Error(`no line in ${league}`);
	return line;
};

describe("career.stats ranks in the whole cohort (plan 42, H1)", () => {
	it("reads the cohort mates of a player that were not asked", () => {
		const game = client(host());
		const id = careerId(game.send("career.create", forge));
		const year = yearOf(game);
		seed(id, cohort(year, "rift-league"));
		const ask = (player: string) =>
			view(
				game.ask("career.stats", { season: year, players: [player] }),
			) as Stats;
		expect(lineOf(ask("p6"), "rift-league").stats.gpm).toMatchObject({
			percentile: 100,
			cohort: 6,
		});
		expect(lineOf(ask("p1"), "rift-league").stats.gpm).toMatchObject({
			percentile: 0,
			cohort: 6,
		});
		expect(ask("p6").lines).toHaveLength(1);
	});

	it("gives no percentile in an international of the career's formats (P4)", () => {
		const game = client(host({ real: true }));
		const id = careerId(
			game.send("career.create", { ...forge, team: "Gen.G", content: "real" }),
		);
		const year = yearOf(game);
		seed(id, [...cohort(year, "LCK"), ...cohort(year, "worlds")]);
		const stats = view(
			game.ask("career.stats", { season: year, players: ["p6"] }),
		) as Stats;
		expect(lineOf(stats, "LCK").stats.gpm).toMatchObject({ percentile: 100 });
		expect(lineOf(stats, "worlds").stats.gpm).toMatchObject({
			percentile: null,
			reason: "international",
		});
		const leaders = view(
			game.ask("career.leaders", {
				season: year,
				league: "worlds",
				view: "players",
			}),
		) as Stats;
		expect(leaders.lines).toHaveLength(6);
		for (const line of leaders.lines)
			expect(line.stats.gpm).toMatchObject({ reason: "international" });
	});
});

describe("previous season outside a career (plan 42, H4)", () => {
	it("comes from the packaged real content", () => {
		const quick = client(createCoreHost(), "quick");
		const [player] = loadRealContent().previousSeason.players;
		if (!player) throw new Error("no previous season");
		const stats = view(
			quick.ask("content.previousStats", { players: [player.player] }),
		) as Stats;
		expect(stats.year).toBe(2026);
		expect(stats.lines[0]).toMatchObject({
			player: player.player,
			games: player.games,
		});
		expect(
			view(
				quick.ask("content.previousLeaders", {
					league: player.league,
					view: "teams",
				}),
			),
		).toMatchObject({ year: 2026, view: "teams" });
	});
});
