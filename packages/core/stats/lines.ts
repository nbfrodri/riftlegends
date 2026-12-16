import {
	MIN_GAMES,
	PLAYER_STATS,
	type PlayerStatKey,
	type PlayerStatLine,
	type PreviousSeason,
	type SeasonStats,
	type StatFigure,
	type StatLeaders,
	type StatRank,
	type StatSums,
	type TeamStatLine,
	type TeamStatSums,
} from "@rift-legends/contracts";
import { type DerivedStat, derivePlayerStats, deriveTeamStats } from "./derive";
import { percentiles } from "./percentile";

// The lines the stats queries answer (plan 42, E6, §3.6): each player's and
// team's sums of a season derived into pro stats, and each player stat
// ranked among the same role, league and season.

/** A player's sums of a season in one league and role. */
export type PlayerSums = StatSums &
	Pick<PlayerStatLine, "player" | "league" | "role">;

/** A team's sums of a season in one league. */
export type TeamSums = TeamStatSums & Pick<TeamStatLine, "team" | "league">;

const STAT_KEYS = Object.keys(PLAYER_STATS) as PlayerStatKey[];

/** A record with `f` of each player stat. */
const eachStat = <T>(f: (stat: PlayerStatKey) => T) =>
	Object.fromEntries(STAT_KEYS.map((stat) => [stat, f(stat)])) as Record<
		PlayerStatKey,
		T
	>;

const INTERNATIONAL: StatRank = {
	percentile: null,
	reason: "international",
	cohort: 0,
};

interface Entry {
	readonly row: PlayerSums;
	readonly stats: Record<PlayerStatKey, DerivedStat>;
	readonly ranks: Map<PlayerStatKey, StatRank>;
}

/** Neutral stats and figures that are not there have no rank anywhere. */
const unranked = (rank: StatRank) =>
	rank.percentile === null &&
	(rank.reason === "neutral" || rank.reason === "no-data");

/**
 * Ranks each stat of the entries of one cohort among themselves; in an
 * international, the stats that could rank say why they do not (P4).
 */
function rank(members: readonly Entry[], international: boolean) {
	for (const stat of STAT_KEYS) {
		const ranked = percentiles(
			PLAYER_STATS[stat].better,
			members.map(({ stats }) => stats[stat]),
		);
		for (const [at, own] of ranked.entries())
			members[at]?.ranks.set(
				stat,
				international && !unranked(own) ? INTERNATIONAL : own,
			);
	}
}

/**
 * The line of each row, in their order, with its percentile in its cohort
 * (its role and league). Every row of those cohorts must be there: a missing
 * player changes the others' rank. Leagues in `internationals` get no
 * percentile (P4).
 */
export function playerStatLines(
	rows: readonly PlayerSums[],
	internationals: ReadonlySet<string> = new Set(),
): PlayerStatLine[] {
	const entries: Entry[] = rows.map((row) => ({
		row,
		stats: derivePlayerStats(row),
		ranks: new Map(),
	}));
	const cohorts = new Map<string, Entry[]>();
	for (const entry of entries) {
		const key = JSON.stringify([entry.row.league, entry.row.role]);
		const cohort = cohorts.get(key);
		if (cohort) cohort.push(entry);
		else cohorts.set(key, [entry]);
	}
	for (const members of cohorts.values())
		rank(
			members,
			members.some(({ row }) => internationals.has(row.league)),
		);
	return entries.map(({ row, stats, ranks }) => ({
		player: row.player,
		league: row.league,
		role: row.role,
		games: row.games,
		wins: row.wins,
		stats: eachStat((stat): StatFigure => {
			const ranked = ranks.get(stat);
			if (!ranked) throw new Error(`No rank of ${stat}`);
			return { ...stats[stat], ...ranked };
		}),
	}));
}

/** The line of each team row, in their order. */
export const teamStatLines = (rows: readonly TeamSums[]): TeamStatLine[] =>
	rows.map((row) => ({
		team: row.team,
		league: row.league,
		games: row.games,
		wins: row.wins,
		stats: deriveTeamStats(row),
	}));

/** The lines with the minimum of games, the only ones the leaders show (P3). */
export const statLeaders = <L extends { readonly games: number }>(
	lines: readonly L[],
): L[] => lines.filter(({ games }) => games >= MIN_GAMES);

/**
 * The lines of `players` in the previous season, ranked among every player
 * of their cohorts. Without one (a career created before it), no data.
 */
export function previousStats(
	previous: PreviousSeason | undefined,
	players: readonly string[],
): SeasonStats {
	if (!previous) return { year: null, lines: [] };
	const asked = new Set(players);
	return {
		year: previous.year,
		lines: playerStatLines(previous.players).filter(({ player }) =>
			asked.has(player),
		),
	};
}

/** What a leaders query asks: a league, maybe a role, and players or teams. */
export interface LeadersFilter {
	readonly league: string;
	readonly role?: PlayerStatLine["role"] | undefined;
	readonly view: StatLeaders["view"];
}

/** The leaders of the previous season, or no data without one. */
export function previousLeaders(
	previous: PreviousSeason | undefined,
	{ league, role, view }: LeadersFilter,
): StatLeaders {
	if (view === "teams")
		return {
			year: previous?.year ?? null,
			view,
			lines: statLeaders(
				teamStatLines(
					(previous?.teams ?? []).filter((team) => team.league === league),
				),
			),
		};
	const rows = (previous?.players ?? []).filter(
		(row) => row.league === league && (role === undefined || row.role === role),
	);
	return {
		year: previous?.year ?? null,
		view,
		lines: statLeaders(playerStatLines(rows)),
	};
}
