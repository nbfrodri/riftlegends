import { statSums, teamStatSums } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	addStatSumsInto,
	addTeamStatSumsInto,
	EMPTY_STAT_SUMS,
	EMPTY_TEAM_STAT_SUMS,
	gameSums,
} from "./sums";

// Plan 42, §3.3 (E5): one `match.ended` folded into the sums of each player
// and each team. The career projections add them up per competition.

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

/** A line of an old record: only the fields every `match.ended` has. */
const oldLine = (team: string, index: number) => ({
	player: `${team}-${ROLES[index % 5]}`,
	team,
	champion: `champ-${index}`,
	kills: index,
	deaths: 2,
	assists: 3,
	gold: 10_000 + index * 100,
	damage: 15_000 + index * 1_000,
	participation: 5_000,
	vision: 30 + index,
	rating: 60,
});

const oldGame = (winner = "blue-team") => ({
	game: 0,
	winner,
	duration: 1_800,
	players: [
		...ROLES.map((_, i) => oldLine("blue-team", i)),
		...ROLES.map((_, i) => oldLine("red-team", i + 5)),
	],
	decisive: [],
});

/** A record with the fields of plan 42 (E4) on every line. */
const detailedGame = () => {
	const game = oldGame();
	return {
		...game,
		players: game.players.map((line, index) => ({
			...line,
			cs: 200 + index,
			gold10: 3_000 + index * 10,
			cs10: 80 + index,
			xp10: 4_000 + index * 20,
			// The game ends before 15:00 for nobody but the support pair.
			...(index % 5 === 4
				? {}
				: { gold15: 5_000 + index * 30, cs15: 120 + index, xp15: 6_500 }),
			damageTaken: 20_000 + index * 500,
			...(index === 1 ? { soloKills: 2 } : {}),
			...(index === 1 ? { firstBlood: "kill" as const } : {}),
			...(index === 2 ? { firstBlood: "assist" as const } : {}),
		})),
		firsts: {
			tower: "red" as const,
			dragon: "blue" as const,
			herald: "blue" as const,
			baron: null,
		},
		dragons: { blue: 3, red: 1 },
	};
};

describe("the sums of one game (plan 42, §3.3)", () => {
	it("gives each line its role by position: blue in role order, then red (J3)", () => {
		const { players } = gameSums(oldGame());
		expect(players.map(({ role }) => role)).toEqual([...ROLES, ...ROLES]);
		expect(players[7]).toMatchObject({
			player: "red-team-mid",
			team: "red-team",
			champion: "champ-7",
		});
	});

	it("adds the base sums and the team totals of every game", () => {
		const { players } = gameSums(oldGame());
		const mid = players[2];
		expect(mid?.sums).toEqual({
			...EMPTY_STAT_SUMS,
			games: 1,
			wins: 1,
			seconds: 1_800,
			kills: 2,
			deaths: 2,
			assists: 3,
			gold: 10_200,
			damage: 17_000,
			vision: 32,
			teamKills: 0 + 1 + 2 + 3 + 4,
			teamDeaths: 10,
			teamGold: 51_000,
			teamDamage: 85_000,
		});
		expect(mid).toMatchObject({ participation: 5_000, rating: 60 });
		expect(players[7]?.sums.wins).toBe(0);
	});

	it("counts an old record in games and seconds, not in the detail (J4)", () => {
		const { players, teams } = gameSums(oldGame());
		for (const { sums } of players) {
			expect(sums.games).toBe(1);
			expect(sums.detailedGames).toBe(0);
			expect(sums.csGames).toBe(0);
			expect(sums.games10).toBe(0);
			expect(statSums.safeParse(sums).success).toBe(true);
		}
		expect(teams).toEqual([
			{
				team: "blue-team",
				sums: { ...EMPTY_TEAM_STAT_SUMS, games: 1, wins: 1, seconds: 1_800 },
			},
			{
				team: "red-team",
				sums: { ...EMPTY_TEAM_STAT_SUMS, games: 1, seconds: 1_800 },
			},
		]);
	});

	it("adds the detail, CS and lane differences of a record with them", () => {
		const { players } = gameSums(detailedGame());
		const jungle = players[1]?.sums;
		expect(jungle).toMatchObject({
			csGames: 1,
			csSeconds: 1_800,
			cs: 201,
			detailedGames: 1,
			detailedSeconds: 1_800,
			damageTaken: 20_500,
			teamDamageTaken: 5 * 20_000 + 500 * (0 + 1 + 2 + 3 + 4),
			soloKills: 2,
			firstBloodKills: 1,
			firstBloodAssists: 0,
			games10: 1,
			// Against the red jungler, five places on.
			goldDiff10: -50,
			csDiff10: -5,
			xpDiff10: -100,
			games15: 1,
			goldDiff15: -150,
			csDiff15: -5,
			xpDiff15: 0,
		});
		expect(players[2]?.sums).toMatchObject({
			firstBloodKills: 0,
			firstBloodAssists: 1,
		});
		// No mark at 15:00: the 10:00 one still counts.
		expect(players[4]?.sums).toMatchObject({
			games10: 1,
			games15: 0,
			goldDiff15: 0,
		});
		for (const { sums } of players)
			expect(statSums.safeParse(sums).success).toBe(true);
	});

	it("counts no ward sample for a detailed line without ward data (#1374)", () => {
		for (const { sums } of gameSums(detailedGame()).players) {
			expect(sums.detailedGames).toBe(1);
			expect(sums).toMatchObject({
				wardGames: 0,
				wardSeconds: 0,
				wardsPlaced: 0,
			});
		}
	});

	it("adds the wards of a line that has them", () => {
		const game = detailedGame();
		const withWards = {
			...game,
			players: game.players.map((line) => ({
				...line,
				wardsPlaced: 12,
				wardsCleared: 4,
				controlWards: 3,
			})),
		};
		expect(gameSums(withWards).players[0]?.sums).toMatchObject({
			wardGames: 1,
			wardSeconds: 1_800,
			wardsPlaced: 12,
			wardsCleared: 4,
			controlWards: 3,
		});
	});

	it("gives no role and no lane marks unless the game has its ten lines", () => {
		const game = detailedGame();
		const short = { ...game, players: game.players.slice(0, 9) };
		const { players } = gameSums(short);
		for (const { role, sums } of players) {
			expect(role).toBe("");
			expect(sums.games10).toBe(0);
			expect(sums.detailedGames).toBe(1);
		}
	});

	it("gives each team its firsts and the dragons of each side", () => {
		const { teams } = gameSums(detailedGame());
		expect(teams).toEqual([
			{
				team: "blue-team",
				sums: {
					games: 1,
					wins: 1,
					seconds: 1_800,
					firstBloods: 1,
					firstTowers: 0,
					firstDragons: 1,
					heralds: 1,
					firstBarons: 0,
					dragons: 3,
					dragonsAgainst: 1,
					dragonGames: 1,
					detailedGames: 1,
				},
			},
			{
				team: "red-team",
				sums: {
					games: 1,
					wins: 0,
					seconds: 1_800,
					firstBloods: 0,
					firstTowers: 1,
					firstDragons: 0,
					heralds: 0,
					firstBarons: 0,
					dragons: 1,
					dragonsAgainst: 3,
					dragonGames: 1,
					detailedGames: 1,
				},
			},
		]);
		for (const { sums } of teams)
			expect(teamStatSums.safeParse(sums).success).toBe(true);
	});

	it("adds two sums field by field in place", () => {
		const [a, b] = gameSums(detailedGame()).players;
		if (!a || !b) throw new Error("no lines");
		const both = { ...a.sums };
		addStatSumsInto(both, b.sums);
		expect(both.games).toBe(2);
		expect(both.goldDiff10).toBe(a.sums.goldDiff10 + b.sums.goldDiff10);
		const fromEmpty = { ...EMPTY_STAT_SUMS };
		addStatSumsInto(fromEmpty, a.sums);
		expect(fromEmpty).toEqual(a.sums);
		const [x, y] = gameSums(detailedGame()).teams;
		if (!x || !y) throw new Error("no teams");
		const bothTeams = { ...x.sums };
		addTeamStatSumsInto(bothTeams, y.sums);
		expect(bothTeams).toMatchObject({
			games: 2,
			dragons: 4,
			dragonsAgainst: 4,
		});
	});
});
