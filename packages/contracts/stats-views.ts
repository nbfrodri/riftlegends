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

/** Which way a stat is better: `neutral` has no best (plan 42, §3.4). */
export type StatBetter = "high" | "low" | "neutral";

/**
 * How to read a derived stat. `scale` is the units in 1: 1 is a whole number,
 * 10 tenths and 100 hundredths, all shown as plain numbers. 10,000 is a share
 * shown as a percentage (2,345 is 23.45 %).
 */
export interface StatDefinition {
	readonly scale: 1 | 10 | 100 | 10_000;
	readonly better: StatBetter;
}

const whole = { scale: 1, better: "high" } as const;
const tenths = { scale: 10, better: "high" } as const;
const hundredths = { scale: 100, better: "high" } as const;
const share = { scale: 10_000, better: "high" } as const;

/**
 * The player stats of plan 42, §3.4. The core derives them; the screens
 * read them with the same scale and direction.
 */
export const PLAYER_STATS = {
	gd10: whole,
	csd10: tenths,
	xpd10: whole,
	gd15: whole,
	csd15: tenths,
	xpd15: whole,
	gpm: tenths,
	cspm: tenths,
	goldShare: share,
	dpm: tenths,
	damageShare: share,
	damageTakenShare: { scale: 10_000, better: "neutral" },
	kda: tenths,
	killParticipation: share,
	deathShare: { scale: 10_000, better: "low" },
	soloKills: whole,
	soloKillsPerGame: hundredths,
	firstBloodRate: share,
	vspm: tenths,
	// Wards per minute in hundredths (user decision, 10-12).
	wpm: hundredths,
	wcpm: hundredths,
	cwpm: hundredths,
} as const satisfies Record<PlayerStatKey, StatDefinition>;

/** The team stats of plan 42, §3.4. */
export const TEAM_STATS = {
	firstBloodRate: share,
	firstTowerRate: share,
	firstDragonRate: share,
	heraldRate: share,
	firstBaronRate: share,
	dragonControl: share,
	averageDuration: { scale: 1, better: "neutral" },
} as const satisfies Record<TeamStatKey, StatDefinition>;

/**
 * Games a stat's sample needs to rank and to show in the leaders (plan 42,
 * P3). Each stat counts its own sample: CSPM needs 8 games with CS.
 */
export const MIN_GAMES = 8;
/** Players with `MIN_GAMES` a cohort needs before anyone gets a percentile. */
export const MIN_COHORT = 5;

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
	"neutral" | "no-data" | "few-games" | "small-cohort" | "international";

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

/**
 * Which figures of a comparison row are the best (R10): every tie at the top,
 * and none for a neutral stat or with fewer than two figures.
 */
export function bestInRow(
	better: StatBetter,
	values: readonly (number | null)[],
): boolean[] {
	const figures = values.filter((value) => value !== null);
	if (better === "neutral" || figures.length < 2)
		return values.map(() => false);
	const sign = better === "low" ? -1 : 1;
	let best = sign * (figures[0] ?? 0);
	for (const value of figures) if (sign * value > best) best = sign * value;
	return values.map((value) => value !== null && sign * value === best);
}
