import { z } from "zod";
import { ROLES } from "./roles";

// What the stats queries take and answer (plan 42, §3.6): `career.stats` and
// `career.leaders` in a career, and `content.previousStats` and
// `content.previousLeaders` outside one, with the previous season only.

const id = z.string().min(1).max(64);
type Role = (typeof ROLES)[number];

/** A season of the career by its year, or the last real one. */
const statSeason = z.union([
	z.literal("previous"),
	z.int().min(1970).max(9999),
]);

/** The lines of up to 10 players (the comparator takes 4). */
const statsParams = { players: z.array(id).min(1).max(10) };

/**
 * The leaders of a league or an international: players of one role or of
 * every role, or teams, which have no role.
 */
const leadersParams = {
	league: id,
	role: z.enum(ROLES).optional(),
	view: z.enum(["players", "teams"]),
};
/** Teams have no role: a leaders query of teams names none. */
const noRoleForTeams = ({
	view,
	role,
}: {
	view: string;
	role?: string | undefined;
}) => view === "players" || role === undefined;
const TEAMS_HAVE_NO_ROLE = { message: "Teams have no role", path: ["role"] };

export const careerStatsQueries = {
	"career.stats": z.strictObject({ season: statSeason, ...statsParams }),
	"career.leaders": z
		.strictObject({ season: statSeason, ...leadersParams })
		.refine(noRoleForTeams, TEAMS_HAVE_NO_ROLE),
};

export const previousStatsQueries = {
	"content.previousStats": z.strictObject(statsParams),
	"content.previousLeaders": z
		.strictObject(leadersParams)
		.refine(noRoleForTeams, TEAMS_HAVE_NO_ROLE),
};

/** The player stats of plan 42, §3.4 (`packages/core/stats/derive.ts`). */
export type PlayerStatKey =
	| "gd10"
	| "csd10"
	| "xpd10"
	| "gd15"
	| "csd15"
	| "xpd15"
	| "gpm"
	| "cspm"
	| "goldShare"
	| "dpm"
	| "damageShare"
	| "damageTakenShare"
	| "kda"
	| "killParticipation"
	| "deathShare"
	| "soloKills"
	| "soloKillsPerGame"
	| "firstBloodRate"
	| "vspm"
	| "wpm"
	| "wcpm"
	| "cwpm";

/** The team stats of plan 42, §3.4. */
export type TeamStatKey =
	| "firstBloodRate"
	| "firstTowerRate"
	| "firstDragonRate"
	| "heraldRate"
	| "firstBaronRate"
	| "dragonControl"
	| "averageDuration";

/**
 * A derived stat: its integer figure (`null` with no divisor) and the games
 * it is measured over.
 */
interface StatValue {
	readonly value: number | null;
	readonly sample: number;
}

/**
 * Why a figure has no percentile: a neutral stat, no figure, fewer games
 * than the minimum, a cohort too small, or an international (P4).
 */
type PercentileReason =
	| "neutral"
	| "no-data"
	| "few-games"
	| "small-cohort"
	| "international";

/**
 * A percentile among the `cohort` players of the same role, league and
 * season with the minimum of games, or why there is none.
 */
export type StatRank = { readonly cohort: number } & (
	| { readonly percentile: number }
	| { readonly percentile: null; readonly reason: PercentileReason }
);

/** A player stat with its rank. */
export type StatFigure = StatValue & StatRank;

/** A player's season in one league (or international) and role. */
export interface PlayerStatLine {
	readonly player: string;
	readonly league: string;
	readonly role: Role;
	readonly games: number;
	readonly wins: number;
	readonly stats: Readonly<Record<PlayerStatKey, StatFigure>>;
}

/** A team's season in one league (or international). */
export interface TeamStatLine {
	readonly team: string;
	readonly league: string;
	readonly games: number;
	readonly wins: number;
	readonly stats: Readonly<Record<TeamStatKey, StatValue>>;
}

/**
 * What `career.stats` and `content.previousStats` answer: a line per league
 * and role of each player asked who played that season. `year` is `null`
 * when there is no previous season (a career created before it, #1331).
 */
export interface SeasonStats {
	readonly year: number | null;
	readonly lines: readonly PlayerStatLine[];
}

/** What `career.leaders` and `content.previousLeaders` answer. */
export type StatLeaders =
	| {
			readonly year: number | null;
			readonly view: "players";
			readonly lines: readonly PlayerStatLine[];
	  }
	| {
			readonly year: number | null;
			readonly view: "teams";
			readonly lines: readonly TeamStatLine[];
	  };
