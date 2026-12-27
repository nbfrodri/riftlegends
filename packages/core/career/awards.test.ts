import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { StageGraph } from "../competition/stage-model";
import { summarizeGames } from "../draft/summary";
import { EMPTY_STAT_SUMS, EMPTY_TEAM_STAT_SUMS } from "../stats/sums";
import { playerOfGame, yearAwards } from "./awards";
import { projectFacts } from "./projections";

const year = 2026;
const graph: StageGraph = {
	nodes: new Map(),
	dependencies: new Map(),
	teams: new Map(),
	leagues: new Set(["spring", "summer"]),
	awards: new Map(),
	incoming: new Map(),
};
const finish = (competition: string) => ({
	year,
	competition,
	position: 1,
	team: "a",
	mvp: null,
});
function line(
	player: string,
	games: number,
	rating: number,
	best: number,
	team = player,
	role: Role = "top",
	competition = "spring",
	wins = games,
) {
	const key = { year, competition, player, role, games };
	return {
		roster: { ...key, team, best, wins },
		stats: {
			...EMPTY_STAT_SUMS,
			...key,
			wins,
			champion: "champ",
			participation: 0,
			rating,
			kills: games,
			deaths: 1,
			assists: 2 * games,
		},
	};
}
function rows(
	lines: ReturnType<typeof line>[],
	order: string[],
	teamGames = 4,
) {
	return {
		honours: [finish("spring"), finish("summer")],
		rosters: lines.map((l) => l.roster),
		players: lines.map((l) => l.stats),
		teams: order.map((team) => ({
			...EMPTY_TEAM_STAT_SUMS,
			year,
			competition: "spring",
			team,
			games: teamGames,
		})),
		placings: order.map((team, i) => ({
			year,
			competition: "spring",
			team,
			stage: "end",
			rank: i + 1,
			position: 0,
		})),
	};
}
const awards = (input: Parameters<typeof yearAwards>[1]) =>
	yearAwards(graph, input, year);
const mvp = (lines: ReturnType<typeof line>[], games = 4) =>
	awards(rows(lines, ["a", "b", "z"], games)).competitions[0]?.mvp;

it("A1: any row order gives identical awards and ties go to the lowest id", async () => {
	const data = rows(
		["z", "b", "a", "c"].map((p) => line(p, 4, 300, 1, "a")),
		["a", "b", "c", "z"],
	);
	const expected = awards(data);
	expect(expected.competitions[0]?.mvp?.player).toBe("a");
	expect(expected.leagues[0]?.teams.map((t) => t[0]?.player)).toEqual([
		"a",
		"b",
		"c",
	]);
	const shuffle = <T>(a: T[]) =>
		fc.shuffledSubarray(a, { minLength: a.length });
	await fc.assert(
		fc.property(
			fc.record({
				honours: shuffle(data.honours),
				rosters: shuffle(data.rosters),
				players: shuffle(data.players),
				teams: shuffle(data.teams),
				placings: shuffle(data.placings),
			}),
			(shuffled) => {
				expect(awards(shuffled)).toEqual(expected);
			},
		),
	);
});
it("A2: require half even for an odd team sample, then compare best, exact mean, wins, id", () => {
	const short = line("a", 2, 200, 2);
	expect(mvp([short], 5)).toBeNull();
	expect(mvp([short, line("z", 3, 120, 1)], 5)?.player).toBe("z");
	expect(mvp([short, line("b", 4, 240, 3)])?.player).toBe("b");
	expect(mvp([line("a", 20, 1600, 1), line("z", 11, 881, 1)], 20)?.player).toBe(
		"z",
	);
	const won = (player: string, wins: number) =>
		line(player, 4, 320, 1, player, "top", "spring", wins);
	expect(mvp([won("a", 2), won("z", 3)])?.player).toBe("z");
});
it("A3: one more best game cannot cost the incumbent the award", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 3 }),
			fc.integer({ min: 0, max: 3 }),
			fc.integer({ min: 0, max: 400 }),
			(a, b, rating) => {
				const lines = [line("a", 4, rating, a), line("b", 4, 300, b)];
				const winner = mvp(lines)?.player;
				expect(winner).toBeDefined();
				for (const l of lines) if (l.roster.player === winner) l.roster.best++;
				expect(mvp(lines)?.player).toBe(winner);
			},
		),
	);
});
it("A4, A6: match the series result and game tie rules, with no league awards for internationals", () => {
	const lines = Array.from({ length: 10 }, (_, i) => ({
		team: i < 5 ? "a" : "b",
		player: String(i),
		champion: String(i),
		rating: i < 5 ? 80 : 99,
		participation: i === 0 ? 1 : 2,
		kills: 2,
		deaths: 1,
		assists: 3,
		gold: 9000,
		damage: 12000,
		vision: 20,
	}));
	const first = { winner: "a", lines };
	const games = [
		first,
		{
			winner: "a",
			lines: lines.map((l, i) =>
				i === 2 ? { ...l, rating: 90, champion: "other" } : l,
			),
		},
	];
	expect(playerOfGame(first)).toMatchObject({
		player: "1",
		rating: 800,
		participation: 2,
	});
	const cup = (type: string) => {
		const competition = "cup",
			stage = "end";
		const facts = [
			{ type: "career.created", team: "a" },
			{
				type: "season.created",
				year,
				competitions: [
					{ id: competition, stages: [{ id: stage, play: { type } }] },
				],
			},
			...games.map((g) => ({
				type: "match.ended",
				winner: g.winner,
				players: g.lines,
				duration: 1500,
			})),
			{
				type: "competition.seriesRecorded",
				competition,
				stage,
				teams: ["a", "b"],
				score: [2, 0],
				winner: "a",
				day: 7,
			},
			{
				type: "competition.stageFinished",
				competition,
				stage,
				standings: ["a", "b"].map((team, i) => ({
					team,
					rank: i + 1,
					seriesWins: 1 - i,
					seriesLosses: i,
				})),
			},
		];
		return awards(
			projectFacts(
				null,
				facts.map((f, position) => ({ ...f, position })),
			).rows,
		);
	};
	const result = cup("singleElim");
	expect(result.leagues).toEqual([]);
	expect(result.competitions[0]?.mvp).toMatchObject({ player: "2", best: 1 });
	expect(result.competitions[0]?.finalMvp).toEqual(summarizeGames(games).mvp);
	expect(cup("roundRobin").competitions[0]?.finalMvp).toBeNull();
});
it("A5: wait for the league to finish, isolate years and leagues, use only the busiest role", () => {
	const data = rows(
		[
			// A transfer: the bonus weighs the place of each of the two clubs.
			line("a", 4, 280, 1),
			line("a", 2, 180, 1, "b"),
			line("a", 3, 300, 3, "a", "mid"),
			line("a", 2, 100, 0, "z", "mid", "summer"),
			line("b", 3, 220, 1),
			line("c", 6, 430, 2),
			line("d", 2, 200, 2),
			line("e", 4, 240, 1),
		],
		["a", "b", "c", "d", "e"],
		6,
	);
	data.honours = [finish("summer"), { ...finish("spring"), year: year - 1 }];
	expect(awards(data).leagues.map((l) => l.league)).toEqual(["summer"]);
	data.honours.push(finish("spring"));
	const [spring, summer] = awards(data).leagues;
	expect(summer?.teams[0]).toMatchObject([
		{ player: "a", role: "mid", games: 2, rating: 500 },
	]);
	expect(spring?.teams.map((t) => t.map((p) => p.player))).toEqual([
		["a"],
		["b"],
		["c"],
	]);
	const top = spring?.teams[0]?.[0];
	if (!top) throw Error("missing top of the first team");
	expect(top.rating + top.bonus).toBe(top.score);
	expect(top).toMatchObject({
		role: "top",
		games: 6,
		best: 2,
		rating: 767,
		bonus: 43,
		score: 810,
	});
});
it("A2, A5: the rows of another year never count", () => {
	const data = rows([line("a", 4, 320, 1), line("b", 4, 321, 1)], ["a", "b"]);
	const expected = awards(data);
	expect(expected.competitions[0]?.mvp?.player).toBe("b");
	const old = rows([line("a", 4, 400, 4)], ["b", "a"]);
	const add = <T extends { year: number }>(rows: T[], more: T[]) =>
		rows.push(...more.map((row) => ({ ...row, year: year - 1 })));
	add(data.honours, old.honours);
	add(data.rosters, old.rosters);
	add(data.players, old.players);
	add(data.teams, old.teams);
	add(data.placings, old.placings);
	expect(awards(data)).toEqual(expected);
});
it("A5: break exact score ties by best games then appearances, in each role", () => {
	const data = rows(
		ROLES.flatMap((role) =>
			["a", "b", "c", "z"].map((id, i) =>
				line(id + role, i + 3, 70 * (i + 3), i === 0 ? 2 : 1, "a", role),
			),
		),
		["a"],
		6,
	);
	expect(
		awards(data).leagues[0]?.teams.map((t) => t.map((p) => p.player)),
	).toEqual(["a", "z", "c"].map((id) => ROLES.map((r) => id + r)));
});
it("A7: add champions and roles once, return K/D/A, games, wins and shared place", () => {
	const data = rows(
		[
			line("z", 1, 70, 1),
			line("z", 1, 75, 0, "z", "mid"),
			line("z", 2, 145, 1),
		],
		["a", "b", "z"],
	);
	const other = data.players[2];
	const shared = data.placings[2];
	if (!other || !shared) throw Error("missing player or placing");
	other.champion = "other";
	shared.rank = 2;
	expect(awards(data).competitions[0]?.mvp).toMatchObject({
		player: "z",
		team: "z",
		place: { from: 2, to: 3 },
		best: 2,
		games: 4,
		wins: 4,
		rating: 725,
		kills: 4,
		deaths: 3,
		assists: 8,
	});
});
it("A9: a better place never hurts and all bonus bands apply", async () => {
	const score = (place: number, rating: number) => {
		const data = rows(
			[line("p", 4, 4 * rating, 1, String(place))],
			["1", "2", "3", "4", "5", "6", "7"],
		);
		const top = awards(data).leagues[0]?.teams[0]?.[0];
		if (!top) throw Error("missing all-pro top");
		return top.score;
	};
	expect([1, 2, 3, 4, 5, 6, 7].map((p) => score(p, 0))).toEqual([
		50, 30, 20, 20, 10, 10, 0,
	]);
	await fc.assert(
		fc.property(
			fc.integer({ min: 1, max: 6 }),
			fc.integer({ min: 0, max: 100 }),
			(place, rating) => {
				expect(score(place, rating)).toBeGreaterThanOrEqual(
					score(place + 1, rating),
				);
			},
		),
	);
});
