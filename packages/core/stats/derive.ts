import type {
	PlayerStatKey,
	StatSums,
	TeamStatKey,
	TeamStatSums,
} from "@rift-legends/contracts";
import { max, roundHalfEven } from "../math/int";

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

/**
 * A derived stat and the games it is measured over (its sample, for the
 * tooltip). `value` is `null` when a divisor is 0: never a made-up 0.
 */
export interface DerivedStat {
	readonly value: number | null;
	readonly sample: number;
}

const whole = { scale: 1, better: "high" } as const;
const tenths = { scale: 10, better: "high" } as const;
const hundredths = { scale: 100, better: "high" } as const;
const share = { scale: 10_000, better: "high" } as const;

/** The player stats of plan 42, §3.4. */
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

export type PlayerStat = keyof typeof PLAYER_STATS;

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

export type TeamStat = keyof typeof TEAM_STATS;

/**
 * `n × scale / d` rounded half to even, or `null` when `d` or the sample is 0.
 * A stat with no games behind it has no figure, even if its divisor is not 0
 * (the KDA divides by at least 1).
 */
function ratio(
	n: number,
	scale: number,
	d: number,
	sample: number,
): DerivedStat {
	return {
		value: d === 0 || sample === 0 ? null : roundHalfEven(n * scale, d),
		sample,
	};
}

/** Derives every player stat from its sums, with integers only (R5). */
export function derivePlayerStats(
	s: StatSums,
): Record<PlayerStat, DerivedStat> {
	const perGame = (n: number, scale: number, games: number) =>
		ratio(n, scale, games, games);
	const perMinute = (n: number) => ratio(n, 600, s.seconds, s.games);
	const wardsPerMinute = (n: number) =>
		ratio(n, 6_000, s.wardSeconds, s.wardGames);
	const of = (n: number, total: number, sample = s.games) =>
		ratio(n, 10_000, total, sample);
	const takedowns = s.kills + s.assists;
	return {
		gd10: perGame(s.goldDiff10, 1, s.games10),
		csd10: perGame(s.csDiff10, 10, s.games10),
		xpd10: perGame(s.xpDiff10, 1, s.games10),
		gd15: perGame(s.goldDiff15, 1, s.games15),
		csd15: perGame(s.csDiff15, 10, s.games15),
		xpd15: perGame(s.xpDiff15, 1, s.games15),
		gpm: perMinute(s.gold),
		cspm: ratio(s.cs, 600, s.csSeconds, s.csGames),
		goldShare: of(s.gold, s.teamGold),
		dpm: perMinute(s.damage),
		damageShare: of(s.damage, s.teamDamage),
		damageTakenShare: of(s.damageTaken, s.teamDamageTaken, s.detailedGames),
		kda: ratio(takedowns, 10, max(s.deaths, 1), s.games),
		killParticipation: of(takedowns, s.teamKills),
		deathShare: of(s.deaths, s.teamDeaths),
		soloKills: ratio(s.soloKills, 1, 1, s.detailedGames),
		soloKillsPerGame: perGame(s.soloKills, 100, s.detailedGames),
		firstBloodRate: perGame(
			s.firstBloodKills + s.firstBloodAssists,
			10_000,
			s.detailedGames,
		),
		vspm: perMinute(s.vision),
		wpm: wardsPerMinute(s.wardsPlaced),
		wcpm: wardsPerMinute(s.wardsCleared),
		cwpm: wardsPerMinute(s.controlWards),
	};
}

/** Derives every team stat from its sums, with integers only (R5). */
export function deriveTeamStats(
	s: TeamStatSums,
): Record<TeamStat, DerivedStat> {
	const rate = (n: number) =>
		ratio(n, 10_000, s.detailedGames, s.detailedGames);
	return {
		firstBloodRate: rate(s.firstBloods),
		firstTowerRate: rate(s.firstTowers),
		firstDragonRate: rate(s.firstDragons),
		heraldRate: rate(s.heralds),
		firstBaronRate: rate(s.firstBarons),
		dragonControl: ratio(
			s.dragons,
			10_000,
			s.dragons + s.dragonsAgainst,
			s.dragonGames,
		),
		averageDuration: ratio(s.seconds, 1, s.games, s.games),
	};
}
