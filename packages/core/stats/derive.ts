import type {
	PlayerStatKey,
	StatSums,
	TeamStatKey,
	TeamStatSums,
} from "@rift-legends/contracts";
import { max, roundHalfEven } from "../math/int";

/**
 * A derived stat and the games it is measured over (its sample, for the
 * tooltip). `value` is `null` when a divisor is 0: never a made-up 0.
 */
export interface DerivedStat {
	readonly value: number | null;
	readonly sample: number;
}

export type PlayerStat = PlayerStatKey;
export type TeamStat = TeamStatKey;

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
