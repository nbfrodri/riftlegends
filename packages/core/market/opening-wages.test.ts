import { expect, it } from "vitest";
import { reputation, startClub } from "../career/reputation";
import { lineupsOf } from "../content/content-index";
import { leagueFinances } from "../content/league-finances";
import fictionalPlayers from "../content/players.json";
import academies from "../content/real/academies.json";
import teamStats from "../content/real/team-stats.json";
import topTeams from "../content/real/teams.json";
import fictionalTeams from "../content/teams.json";
import { clubBudget } from "../finance/budget";
import { openingContracts } from "./opening-contracts";
import { realOpening } from "./opening-contracts.fixtures";

// Plan 30 §3 (#1609): every club can pay the squad it starts with.

const { teams, ...world } = realOpening();
const contracts = openingContracts({ ...world, teams });

const total = (amounts: readonly number[]) =>
	amounts.reduce((sum, amount) => sum + amount, 0);

const leagueTeams = (league: string) =>
	teams.filter((team) => team.league === league);

type Team = (typeof teams)[number];

const rankIn = (ranked: readonly Team[], { league, seed }: Team) =>
	ranked.filter((rival) => rival.league === league && rival.seed < seed)
		.length + 1;

const salaryOf = new Map<string, number>([
	...contracts.players.map(({ player, salary }) => [player, salary] as const),
	...contracts.staff.map(({ staff, salary }) => [staff, salary] as const),
]);

/**
 * Players and staff of a team, without its academy. Someone in both lists has
 * a single contract, counted once and in the team that signed it.
 */
const signedBy = new Map<string, string>([
	...world.staff.map(({ id, team }) => [id, team] as const),
	...world.players
		.filter(({ id }) => contracts.players.some(({ player }) => player === id))
		.map(({ id, team }) => [id, team] as const),
]);

const wagesOf = (team: string) =>
	total(
		[...signedBy].flatMap(([id, signer]) =>
			signer === team ? [salaryOf.get(id) ?? 0] : [],
		),
	);

/** What the board pays: an academy's wages are its club's (plan 53 §4.4). */
const billOf = (team: string) =>
	total(
		[
			team,
			...academies.flatMap(({ club, academy }) =>
				club === team ? [academy] : [],
			),
		].map(wagesOf),
	);

function openingBudget(team: Team, ranked: readonly Team[]) {
	const start = startClub(
		ranked.map(({ id, league, seed }) => ({
			id,
			competition: league,
			rank: seed,
		})),
		team.id,
	);
	if (!start) throw new Error(`No start for ${team.id}`);
	return clubBudget({
		league: leagueFinances(team.league),
		leagueRank: rankIn(ranked, team),
		reputation: reputation({ seasons: [], start }).value,
		results: teamStats.teams.find((row) => row.team === team.id) ?? null,
		verdicts: [],
		unspent: 0,
	});
}

/** Wages take at most 85 % of a limit on the first day (plan 30 §3). */
const fits = (wages: number, limit: number) => wages * 100 <= limit * 85;

it("no club starts with wages over 85 % of what its board allows", () => {
	const owned = new Set(academies.map(({ academy }) => academy));
	const over = teams.flatMap((team) => {
		// The career ranks the top leagues alone until the second divisions play.
		const worlds = topTeams.some(({ id }) => id === team.id)
			? [topTeams, teams]
			: [teams];
		const bill = owned.has(team.id) ? wagesOf(team.id) : billOf(team.id);
		return worlds
			.map((ranked) => openingBudget(team, ranked).wageCap.value)
			.filter((cap) => !fits(bill, cap))
			.map((cap) => `${team.league} ${team.id}: ${bill} of ${cap}`);
	});
	expect(over).toEqual([]);
});

it("nor over 85 % of its league cap, where the academy does not count", () => {
	const capped = teams.flatMap((team) => {
		const { salaryCap } = leagueFinances(team.league);
		return salaryCap === undefined ? [] : [{ team, salaryCap }];
	});
	expect(capped).toHaveLength(
		leagueTeams("LCK").length + leagueTeams("LCK CL").length,
	);
	for (const { team, salaryCap } of capped)
		expect(fits(wagesOf(team.id), salaryCap), team.id).toBe(true);
});

it("no club of the fictional league starts over its cap either", () => {
	const fictional = fictionalTeams.map((team) => ({
		...team,
		league: "rift-league",
	}));
	const signed = openingContracts({
		season: world.season,
		players: fictionalPlayers as typeof world.players,
		staff: [],
		teams: fictional,
		ends: { players: [], staff: [] },
	});
	const over = fictional.filter((team) => {
		const bill = total(
			fictionalPlayers.flatMap((player, index) =>
				player.team === team.id ? [signed.players[index]?.salary ?? 0] : [],
			),
		);
		return !fits(bill, openingBudget(team, fictional).wageCap.value);
	});
	expect(over).toEqual([]);
});

it("every club can start with some money for transfers", () => {
	for (const team of teams)
		expect(openingBudget(team, teams).transferBudget.value).toBeGreaterThan(0);
});

it("the average LEC starter earns what was published for 2025, within a tenth", () => {
	const lineups = lineupsOf(world.players);
	const starters = leagueTeams("LEC").flatMap(({ id }) =>
		[...(lineups.get(id)?.values() ?? [])].map(
			(player) => salaryOf.get(player.id) ?? 0,
		),
	);
	expect(starters).toHaveLength(50);
	const mean = total(starters) / starters.length;
	// 240,000 euros (plan 30 §8.4), about 270,000 dollars.
	expect(mean).toBeGreaterThan(243_000);
	expect(mean).toBeLessThan(297_000);
});
