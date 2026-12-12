import type { StatSums, TeamStatSums } from "@rift-legends/contracts";
import { ROLES, statSums, teamStatSums } from "@rift-legends/contracts";

// Plan 42, §3.3 (E5): one `match.ended` folded into the sums of each player
// and team. The career projections add them up per season and competition;
// `derive.ts` turns the sums into the stats the player sees.

type Role = (typeof ROLES)[number];
type Side = "blue" | "red";

/**
 * A line of `match.ended`. The fields after `rating` come with plan 42 (E4)
 * and are absent in older records (R2): their game counts in the base sums
 * only.
 */
interface EndedLine {
	readonly player: string;
	readonly team: string;
	readonly champion: string;
	readonly kills: number;
	readonly deaths: number;
	readonly assists: number;
	readonly gold: number;
	readonly damage: number;
	/** Share of the team's kills, per 10,000. */
	readonly participation: number;
	readonly vision: number;
	readonly rating: number;
	readonly cs?: number;
	readonly gold10?: number;
	readonly cs10?: number;
	readonly xp10?: number;
	readonly gold15?: number;
	readonly cs15?: number;
	readonly xp15?: number;
	readonly damageTaken?: number;
	readonly soloKills?: number;
	readonly firstBlood?: "kill" | "assist";
	/** Estimated by the simulation from the vision (#1374). */
	readonly wardsPlaced?: number;
	readonly wardsCleared?: number;
	readonly controlWards?: number;
}

/** The fields of `match.ended` the sums read. */
export interface EndedGame {
	readonly winner: string;
	/** In seconds. */
	readonly duration: number;
	/** Blue in role order, then red (plan 08). */
	readonly players: readonly EndedLine[];
	readonly firsts?: Readonly<
		Record<"tower" | "dragon" | "herald" | "baron", Side | null>
	>;
	readonly dragons?: Readonly<Record<Side, number>>;
}

/** What one line adds: its sums and the two sums kept for #764 and #731. */
export interface PlayerGameSums {
	readonly player: string;
	readonly team: string;
	/** `""` when the game does not have its ten lines. */
	readonly role: Role | "";
	readonly champion: string;
	readonly sums: StatSums;
	/** Sum of the shares of the team's kills, per 10,000 each game. */
	readonly participation: number;
	/** Sum of the game ratings. */
	readonly rating: number;
}

export interface TeamGameSums {
	readonly team: string;
	readonly sums: TeamStatSums;
}

/** The fields of `StatSums` and `TeamStatSums`, in contract order. */
export const STAT_KEYS = Object.keys(statSums.shape) as (keyof StatSums)[];
export const TEAM_STAT_KEYS = Object.keys(
	teamStatSums.shape,
) as (keyof TeamStatSums)[];

const zeros = (keys: readonly string[]) =>
	Object.fromEntries(keys.map((key) => [key, 0]));

export const EMPTY_STAT_SUMS = zeros(STAT_KEYS) as StatSums;

export const EMPTY_TEAM_STAT_SUMS = zeros(TEAM_STAT_KEYS) as TeamStatSums;

type Summed<K extends string> = Record<K, number>;

/** Adds `b` to `target` in place, over `keys` only. */
function addInto<K extends string>(
	keys: readonly K[],
	target: Summed<K>,
	b: Readonly<Summed<K>>,
) {
	for (const key of keys) target[key] += b[key];
}

/** Adds `b` to `target` in place: the fold keeps one row per key. */
export const addStatSumsInto = (target: Summed<keyof StatSums>, b: StatSums) =>
	addInto(STAT_KEYS, target, b);

export const addTeamStatSumsInto = (
	target: Summed<keyof TeamStatSums>,
	b: TeamStatSums,
) => addInto(TEAM_STAT_KEYS, target, b);

/** `a` plus `b`, field by field. */
export function addStatSums(a: StatSums, b: StatSums): StatSums {
	const sum = { ...a };
	addStatSumsInto(sum, b);
	return sum;
}

export function addTeamStatSums(a: TeamStatSums, b: TeamStatSums) {
	const sum = { ...a };
	addTeamStatSumsInto(sum, b);
	return sum;
}

const sideOf = (index: number): Side => (index < 5 ? "blue" : "red");

/** The lead over the lane rival at one mark, if both lines have it. */
function lane(
	line: EndedLine,
	rival: EndedLine | undefined,
	[gold, cs, xp]: readonly [
		"gold10" | "gold15",
		"cs10" | "cs15",
		"xp10" | "xp15",
	],
) {
	const mine = [line[gold], line[cs], line[xp]];
	const theirs = [rival?.[gold], rival?.[cs], rival?.[xp]];
	if ([...mine, ...theirs].some((value) => value === undefined)) return null;
	const [g = 0, c = 0, x = 0] = mine;
	const [rg = 0, rc = 0, rx = 0] = theirs;
	return { gold: g - rg, cs: c - rc, xp: x - rx };
}

function lineSums(
	game: EndedGame,
	line: EndedLine,
	rival: EndedLine | undefined,
	team: readonly EndedLine[],
): StatSums {
	const total = (field: "kills" | "deaths" | "gold" | "damage") =>
		team.reduce((sum, mate) => sum + mate[field], 0);
	const { duration } = game;
	const detailed = line.damageTaken !== undefined;
	const at10 = detailed ? lane(line, rival, ["gold10", "cs10", "xp10"]) : null;
	const at15 = at10 ? lane(line, rival, ["gold15", "cs15", "xp15"]) : null;
	return {
		...EMPTY_STAT_SUMS,
		games: 1,
		wins: line.team === game.winner ? 1 : 0,
		seconds: duration,
		kills: line.kills,
		deaths: line.deaths,
		assists: line.assists,
		gold: line.gold,
		damage: line.damage,
		vision: line.vision,
		teamKills: total("kills"),
		teamDeaths: total("deaths"),
		teamGold: total("gold"),
		teamDamage: total("damage"),
		...(line.cs === undefined
			? {}
			: { csGames: 1, csSeconds: duration, cs: line.cs }),
		...(detailed && {
			detailedGames: 1,
			detailedSeconds: duration,
			damageTaken: line.damageTaken ?? 0,
			teamDamageTaken: team.reduce(
				(sum, mate) => sum + (mate.damageTaken ?? 0),
				0,
			),
			soloKills: line.soloKills ?? 0,
			firstBloodKills: line.firstBlood === "kill" ? 1 : 0,
			firstBloodAssists: line.firstBlood === "assist" ? 1 : 0,
		}),
		// The simulation estimates the wards from the vision (plan 42, P1;
		// #1374); a line without them adds no ward sample, so its ward stats
		// show no figure rather than 0.
		...(detailed &&
			line.wardsPlaced !== undefined && {
				wardGames: 1,
				wardSeconds: duration,
				wardsPlaced: line.wardsPlaced,
				wardsCleared: line.wardsCleared ?? 0,
				controlWards: line.controlWards ?? 0,
			}),
		...(at10 && {
			games10: 1,
			goldDiff10: at10.gold,
			csDiff10: at10.cs,
			xpDiff10: at10.xp,
		}),
		...(at15 && {
			games15: 1,
			goldDiff15: at15.gold,
			csDiff15: at15.cs,
			xpDiff15: at15.xp,
		}),
	};
}

function teamSums(
	game: EndedGame,
	team: string,
	side: Side,
	lines: readonly EndedLine[],
): TeamStatSums {
	const { firsts, dragons } = game;
	const took = (first: Side | null | undefined) => (first === side ? 1 : 0);
	const other: Side = side === "blue" ? "red" : "blue";
	return {
		...EMPTY_TEAM_STAT_SUMS,
		games: 1,
		wins: team === game.winner ? 1 : 0,
		seconds: game.duration,
		...(firsts && {
			detailedGames: 1,
			firstBloods: lines.some(({ firstBlood }) => firstBlood === "kill")
				? 1
				: 0,
			firstTowers: took(firsts.tower),
			firstDragons: took(firsts.dragon),
			heralds: took(firsts.herald),
			firstBarons: took(firsts.baron),
		}),
		...(dragons && {
			dragonGames: 1,
			dragons: dragons[side],
			dragonsAgainst: dragons[other],
		}),
	};
}

/**
 * The sums one game adds to each of its players and teams. A line's role is
 * its place in `players` (J3); its lane rival is the line of the same role
 * on the other side. Both need the game's ten lines: without them, no role
 * and no lane marks.
 */
export function gameSums(game: EndedGame): {
	players: PlayerGameSums[];
	teams: TeamGameSums[];
} {
	const { players: lines } = game;
	const whole = lines.length === 10;
	const players = lines.map((line, index): PlayerGameSums => {
		const rival = whole ? lines[index < 5 ? index + 5 : index - 5] : undefined;
		const team = lines.filter((mate) => mate.team === line.team);
		return {
			player: line.player,
			team: line.team,
			role: whole ? (ROLES[index % 5] as Role) : "",
			champion: line.champion,
			sums: lineSums(game, line, rival, team),
			participation: line.participation,
			rating: line.rating,
		};
	});
	const sides = new Map<string, Side>();
	lines.forEach(({ team }, index) => {
		if (!sides.has(team)) sides.set(team, sideOf(index));
	});
	const teams = [...sides].map(([team, side]) => ({
		team,
		sums: teamSums(
			game,
			team,
			side,
			lines.filter((line) => line.team === team),
		),
	}));
	return { players, teams };
}
