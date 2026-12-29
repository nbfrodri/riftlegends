import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import type { RealProBase } from "@rift-legends/contracts/real-pro-base";
import type { RealProChampions } from "@rift-legends/contracts/real-pro-champions";
import type { RealProEarly } from "@rift-legends/contracts/real-pro-early";
import type { RealProFights } from "@rift-legends/contracts/real-pro-fights";
import type { RealProGanks } from "@rift-legends/contracts/real-pro-ganks";
import type { RealProGold } from "@rift-legends/contracts/real-pro-gold";
import type { RealProLeads } from "@rift-legends/contracts/real-pro-leads";
import type { RealProPlates } from "@rift-legends/contracts/real-pro-plates";
import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import {
	type Client,
	type ClientOptions,
	StaleCache,
	wikiUrl,
} from "./client.ts";
import { lanePressureRows, serializeLanePressure } from "./lane-pressure.ts";
import {
	natureTimelineRows,
	serializeNatureTimelines,
} from "./nature-timelines.ts";
import { proStatRows, roleReference, serializeProStats } from "./pro-stats.ts";
import { inList } from "./queries.ts";
import { leagues } from "./scope.ts";
import { baronFights } from "./timeline-baron-fights.ts";
import { baronGold } from "./timeline-baron-gold.ts";
import { baronTakes, sameTeamBarons } from "./timeline-baron-takes.ts";
import { baronTowers } from "./timeline-baron-towers.ts";
import { baronTimings } from "./timeline-barons.ts";
import { baseAggregate, cleanNexusLine } from "./timeline-base.ts";
import {
	baronSieges,
	baseWithoutReach,
	nexusSieges,
	pitsAfterFight,
	stolenBarons,
} from "./timeline-base-sieges.ts";
import { chases } from "./timeline-chases.ts";
import { inhibitorFights, openBaseDelays } from "./timeline-closing.ts";
import { dives } from "./timeline-dives.ts";
import { earlyMinutes, isEarlySkirmish } from "./timeline-early-minutes.ts";
import { earlyPlates } from "./timeline-early-plates.ts";
import { fightScores, fightsBySpan } from "./timeline-fight-scores.ts";
import { fullTeams } from "./timeline-full-teams.ts";
import { gankTrades, loneGanks } from "./timeline-gank-trades.ts";
import { goldWeights } from "./timeline-gold-weight.ts";
import { invades } from "./timeline-invades.ts";
import { laneKills, specialKills } from "./timeline-kills.ts";
import {
	baseTurretChain,
	laneTowers,
	outerWithoutReach,
} from "./timeline-lane-towers.ts";
import {
	baronAfterFight,
	baronAfterPick,
	elderEdge,
} from "./timeline-lead-barons.ts";
import {
	closingDefenders,
	closings,
	firstInhibitors as inhibitorsWithNumbers,
	innerTowers,
} from "./timeline-leads.ts";
import {
	melee,
	mobility,
	mobilityPicksOf,
	type PickedChampion,
} from "./timeline-mobility.ts";
import { paceAggregate } from "./timeline-pace.ts";
import {
	digestPlayers,
	emptyPlayers,
	type PlayerDetail,
} from "./timeline-players.ts";
import {
	type RoamChampion,
	type RoamerKinds,
	roamerKindsOf,
	roams,
} from "./timeline-roams.ts";
import { sieges } from "./timeline-sieges.ts";
import {
	absences,
	bp,
	buffAge,
	conversionWindow,
	fightGap,
	fightsOf,
	hasReach,
	levelAt,
	type PlayersUp,
	percentile,
	playersUp,
	roles,
	spread,
	teamOf,
} from "./timeline-stats.ts";
import {
	inLane,
	playsAggregate,
	varietyAggregate,
} from "./timeline-variety.ts";

/**
 * Riot match timelines that Leaguepedia stores (`V5 data:<id>/Timeline`).
 * Each one is reduced to a `GameDigest` before it is cached, and only the
 * aggregates of many games are published: no game or team is kept, and a
 * player only as their lane pressure percentile (`lane-pressure.ts`).
 * LPL has no timelines.
 */

export type Team = 100 | 200;
type Kind = "baron" | "dragon" | "herald" | "tower" | "inhibitor";
export type Lane = "top" | "mid" | "bot";
/** Outer, inner, inhibitor and nexus turrets. */
type TurretTier = 1 | 2 | 3 | 4;
export type Kill = [
	second: number,
	victim: number,
	killer: number,
	assists: number[],
	x: number,
	y: number,
	turret: 0 | 1,
];

/** Everything the aggregates need from one game; seconds, no names. */
export interface GameDigest {
	/** Second of GAME_END. */
	end: number;
	winner: Team;
	/** `[second, participantId]`, sorted. Participants 1-5 are blue, 6-10 red. */
	deaths: [number, number][];
	/** Per participant, the second of each level-up from level 2. */
	levels: number[][];
	/** `[second, kind, team that took it]`, sorted. */
	objectives: [number, Kind, Team][];
	/** Total gold of each participant at the 14:00 frame; null if the game ended before. */
	gold14: number[] | null;
	/**
	 * `[second, victim, killer, assistants, x, y, turret hit]` of each kill
	 * with a position (#1394): killer 0 is a turret, minion or monster, and
	 * the last field is 1 when a turret damaged the victim. `deaths` keeps
	 * every death, for the aggregates before #1394.
	 */
	kills: Kill[];
	/** `[second, team that took it]` of each void grub taken (#1394). */
	grubs: [number, Team][];
	/** `[second, team that owned it, lane, tier]` of each lane turret that fell (#1394). */
	turrets: [number, Team, Lane, TurretTier][];
	/** Turret plates as `[lane, team that took it, second]` (the second since #1394). */
	plates: [Lane, Team, number][];
	/**
	 * Total gold of the blue and the red team at the first frame at or after
	 * each 5 minutes (5:00, 10:00, ...) up to the end of the game (#1113).
	 */
	gold5: [number, number][];
	/** Total gold of both teams in the last frame; null without participant frames. */
	goldEnd: [number, number] | null;
	/** Per-participant marks, wards, damage taken and kills (plan 42, #1329). */
	players: PlayerDetail;
}

const other = (team: Team): Team => (team === 100 ? 200 : 100);
const seconds = (milliseconds: unknown) => {
	if (typeof milliseconds !== "number" || !Number.isFinite(milliseconds))
		throw new Error("Invalid timeline timestamp");
	return Math.floor(milliseconds / 1000);
};
const monsters: Record<string, Kind> = {
	BARON_NASHOR: "baron",
	DRAGON: "dragon",
	RIFTHERALD: "herald",
};
const buildings: Record<string, Kind> = {
	TOWER_BUILDING: "tower",
	INHIBITOR_BUILDING: "inhibitor",
};
const lanes: Record<string, Lane> = {
	TOP_LANE: "top",
	MID_LANE: "mid",
	BOT_LANE: "bot",
};
const tiers: Record<string, TurretTier> = {
	OUTER_TURRET: 1,
	INNER_TURRET: 2,
	BASE_TURRET: 3,
	NEXUS_TURRET: 4,
};
/** Second of the frame whose gold is kept: plates fall at 14:00. */
const goldSecond = 14 * 60;

/** Each participant's total gold in the first frame at or after 14:00. */
function goldAt14(frames: unknown[]): number[] | null {
	const frame = frames.find(
		(entry) =>
			typeof (entry as { timestamp?: unknown })?.timestamp === "number" &&
			seconds((entry as { timestamp: number }).timestamp) >= goldSecond,
	) as
		| { participantFrames?: Record<string, { totalGold?: unknown }> }
		| undefined;
	if (!frame) return null;
	const gold = Array.from(
		{ length: 10 },
		(_, index) => frame.participantFrames?.[String(index + 1)]?.totalGold,
	);
	return gold.every((value) => Number.isSafeInteger(value))
		? (gold as number[])
		: null;
}

const goldMark = 5 * 60;

/** Blue and red total gold in `frame`; null when a participant lacks it. */
function teamGold(frame: unknown): [number, number] | null {
	const { participantFrames } = (frame ?? {}) as {
		participantFrames?: Record<string, { totalGold?: unknown }>;
	};
	const gold = Array.from(
		{ length: 10 },
		(_, index) => participantFrames?.[String(index + 1)]?.totalGold,
	);
	if (!gold.every((value) => Number.isSafeInteger(value))) return null;
	const sum = (list: unknown[]) =>
		(list as number[]).reduce((total, value) => total + value, 0);
	return [sum(gold.slice(0, 5)), sum(gold.slice(5))];
}

/** Team gold every 5 minutes, in the first frame at or after each mark. */
function goldEvery5(frames: unknown[]): [number, number][] {
	const marks: [number, number][] = [];
	for (const frame of frames) {
		const stamp = (frame as { timestamp?: unknown })?.timestamp;
		if (typeof stamp !== "number") continue;
		if (seconds(stamp) < (marks.length + 1) * goldMark) continue;
		const gold = teamGold(frame);
		if (!gold) break;
		marks.push(gold);
	}
	return marks;
}

interface RawEvent {
	type?: string;
	timestamp?: number;
	participantId?: number;
	victimId?: number;
	killerId?: number;
	assistingParticipantIds?: unknown;
	position?: { x?: unknown; y?: unknown };
	victimDamageReceived?: { type?: unknown }[];
	towerType?: string;
	killerTeamId?: number;
	teamId?: number;
	winningTeam?: number;
	monsterType?: string;
	buildingType?: string;
	laneType?: string;
}

const participant = (id: unknown): id is number =>
	typeof id === "number" && id >= 1 && id <= 10;

/** The kill of `victim` with its killer, assistants and position; null without a position. */
function killOf(event: RawEvent, victim: number): Kill | null {
	const { x, y } = event.position ?? {};
	if (typeof x !== "number" || typeof y !== "number") return null;
	const assists = Array.isArray(event.assistingParticipantIds)
		? event.assistingParticipantIds.filter(participant)
		: [];
	const turret = (event.victimDamageReceived ?? []).some(
		(damage) => damage?.type === "TOWER",
	);
	return [
		seconds(event.timestamp),
		victim,
		participant(event.killerId) ? event.killerId : 0,
		assists,
		Math.round(x),
		Math.round(y),
		turret ? 1 : 0,
	];
}

/** Reduces a Riot v5 timeline; throws when it is not one. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function digestTimeline(raw: unknown): GameDigest {
	const frames = (raw as { frames?: unknown } | null)?.frames;
	if (!Array.isArray(frames)) throw new Error("Invalid timeline");
	const digest: GameDigest = {
		end: -1,
		winner: 100,
		deaths: [],
		kills: [],
		grubs: [],
		turrets: [],
		levels: Array.from({ length: 10 }, () => []),
		objectives: [],
		gold14: null,
		plates: [],
		gold5: [],
		goldEnd: null,
		players: emptyPlayers(),
	};
	for (const frame of frames) {
		for (const event of (frame?.events ?? []) as RawEvent[]) {
			if (event.type === "CHAMPION_KILL") {
				const victim = Number(event.victimId);
				if (victim >= 1 && victim <= 10) {
					digest.deaths.push([seconds(event.timestamp), victim]);
					const kill = killOf(event, victim);
					if (kill) digest.kills.push(kill);
				}
			} else if (event.type === "LEVEL_UP") {
				const pid = Number(event.participantId);
				if (pid >= 1 && pid <= 10)
					digest.levels[pid - 1]?.push(seconds(event.timestamp));
			} else if (
				event.type === "ELITE_MONSTER_KILL" &&
				event.monsterType === "HORDE"
			) {
				if (event.killerTeamId === 100 || event.killerTeamId === 200)
					digest.grubs.push([seconds(event.timestamp), event.killerTeamId]);
			} else if (event.type === "ELITE_MONSTER_KILL") {
				const kind = monsters[event.monsterType ?? ""];
				if (kind && (event.killerTeamId === 100 || event.killerTeamId === 200))
					digest.objectives.push([
						seconds(event.timestamp),
						kind,
						event.killerTeamId,
					]);
			} else if (event.type === "BUILDING_KILL") {
				const kind = buildings[event.buildingType ?? ""];
				if (kind && (event.teamId === 100 || event.teamId === 200))
					digest.objectives.push([
						seconds(event.timestamp),
						kind,
						other(event.teamId),
					]);
				const lane = lanes[event.laneType ?? ""];
				const tier = tiers[event.towerType ?? ""];
				if (lane && tier && (event.teamId === 100 || event.teamId === 200))
					digest.turrets.push([
						seconds(event.timestamp),
						event.teamId,
						lane,
						tier,
					]);
			} else if (event.type === "TURRET_PLATE_DESTROYED") {
				const lane = lanes[event.laneType ?? ""];
				if (lane && (event.teamId === 100 || event.teamId === 200))
					digest.plates.push([
						lane,
						other(event.teamId),
						seconds(event.timestamp),
					]);
			} else if (event.type === "GAME_END") {
				if (event.winningTeam !== 100 && event.winningTeam !== 200)
					throw new Error("Invalid timeline winner");
				digest.end = seconds(event.timestamp);
				digest.winner = event.winningTeam;
			}
		}
	}
	if (digest.end < 0) throw new Error("Timeline without GAME_END");
	digest.gold14 = goldAt14(frames);
	digest.gold5 = goldEvery5(frames);
	digest.goldEnd = teamGold(frames.at(-1));
	digest.players = digestPlayers(frames);
	const byTime = (a: [number, ...unknown[]], b: [number, ...unknown[]]) =>
		a[0] - b[0];
	digest.deaths.sort(byTime);
	digest.kills.sort(byTime);
	digest.grubs.sort(byTime);
	digest.turrets.sort(byTime);
	digest.objectives.sort(byTime);
	for (const list of digest.levels) list.sort((a, b) => a - b);
	return digest;
}

const lateFrom = 25 * 60;
/** The end of the laning phase: plan 45 counts the trades from 14:00. */
const laningEnd = 14 * 60;
const minCurveGames = 30;
const maxCurveMinutes = 60;

/** Each fight's first and last second and the players each team lost. */
function fights(digest: GameDigest) {
	return fightsOf(digest.deaths).map((deaths) => {
		const lost = { 100: 0, 200: 0 };
		for (const [, pid] of deaths) lost[teamOf(pid)]++;
		return {
			first: deaths[0]?.[0] ?? 0,
			last: deaths.at(-1)?.[0] ?? 0,
			lost,
			deaths,
		};
	});
}

/**
 * The fights a team won by kills, with the margin (3 and more alike) and the
 * winner's first objective within 60 s of the fight's last death (K20).
 */
function wonFights(game: GameDigest) {
	return fights(game).flatMap((fight) => {
		const margin = Math.abs(fight.lost[100] - fight.lost[200]);
		if (!margin) return [];
		const winner: Team = fight.lost[100] < fight.lost[200] ? 100 : 200;
		const taken = game.objectives.find(
			([second, , team]) =>
				team === winner &&
				second > fight.last &&
				second <= fight.last + conversionWindow,
		);
		return [{ fight, winner, margin: Math.min(margin, 3), taken }];
	});
}

/**
 * The pro plays (#1396): the killers and assistant sets of hunts, fights and
 * ganks, and, of the K20 fights won by 1, 2 and 3 or more that the winner
 * converted, the seconds from the last death to the first objective (index
 * 0 is 1 s).
 */
export function proPlays(
	games: readonly GameDigest[],
	roamerKinds: readonly (RoamerKinds | undefined)[] = [],
): Omit<RealProPlays, "provenance" | "games"> {
	const delays = [1, 2, 3].map(() =>
		Array.from({ length: conversionWindow }, () => 0),
	);
	for (const game of games)
		for (const { fight, margin, taken } of wonFights(game)) {
			if (!taken) continue;
			const counts = delays[margin - 1] as number[];
			const index = taken[0] - fight.last - 1;
			counts[index] = (counts[index] ?? 0) + 1;
		}
	const [one = [], two = [], more = []] = delays;
	return {
		...playsAggregate(games),
		conversionDelays: [one, two, more],
		trades: trades(games),
		earlyTrades: earlyTrades(games),
		...deathPacing(games),
		fightRate: fightRate(games),
		firstInhibitors: firstInhibitors(games),
		firstInhibitorMinutes: firstInhibitorMinutes(games),
		inhibitors: inhibitorCounts(games),
		baseTurrets: baseTurrets(games),
		openBase: openBase(games),
		sieges: sieges(games),
		dives: dives(games),
		invades: invades(games),
		laneKills: laneKills(games),
		roams: roams(games, roamerKinds),
	};
}

/** The minutes the first inhibitors are counted by: 20:00 to 29:59. */
const inhibitorMinutes = { from: 20, count: 10 } as const;

/**
 * Each team's first inhibitor by the minute it fell, from 20:00 to 29:59,
 * and the seconds played in each of those minutes over every game (K19).
 */
function firstInhibitorMinutes(
	games: readonly GameDigest[],
): RealProPlays["firstInhibitorMinutes"] {
	const taken = Array.from({ length: inhibitorMinutes.count }, () => 0);
	const seconds = Array.from({ length: inhibitorMinutes.count }, () => 0);
	for (const game of games) {
		seconds.forEach((_, index) => {
			const start = (inhibitorMinutes.from + index) * 60;
			seconds[index] =
				(seconds[index] ?? 0) + Math.max(0, Math.min(60, game.end - start));
		});
		const seen = new Set<Team>();
		for (const [second, kind, team] of game.objectives) {
			if (kind !== "inhibitor" || seen.has(team)) continue;
			seen.add(team);
			const index = Math.floor(second / 60) - inhibitorMinutes.from;
			if (index >= 0 && index < inhibitorMinutes.count)
				taken[index] = (taken[index] ?? 0) + 1;
		}
	}
	return { taken, seconds };
}

/**
 * The games by how many inhibitors fell in them, in all and only each team's
 * second or later (#1474): a histogram, so the sim can compare the mean and
 * its spread.
 */
function inhibitorCounts(
	games: readonly GameDigest[],
): RealProPlays["inhibitors"] {
	const all = [0];
	const later = [0];
	const tally = (counts: number[], n: number) => {
		while (counts.length <= n) counts.push(0);
		counts[n] = (counts[n] ?? 0) + 1;
	};
	for (const game of games) {
		const takers = game.objectives
			.filter(([, kind]) => kind === "inhibitor")
			.map(([, , team]) => team);
		tally(all, takers.length);
		tally(later, takers.length - new Set(takers).size);
	}
	return { all, later };
}

/** The second before which a base turret is early: 25:00. */
const earlyBase = 25 * 60;

/**
 * The games by how many base (inhibitor) turrets fell in them, and how many
 * of those fell before 25:00 (#1474).
 */
function baseTurrets(
	games: readonly GameDigest[],
): RealProPlays["baseTurrets"] {
	const all = [0];
	let before25 = 0;
	for (const game of games) {
		const seconds = game.turrets
			.filter(([, , , tier]) => tier === 3)
			.map(([second]) => second);
		while (all.length <= seconds.length) all.push(0);
		all[seconds.length] = (all[seconds.length] ?? 0) + 1;
		before25 += seconds.filter((second) => second < earlyBase).length;
	}
	return { all, before25 };
}

/** Where the phases of the fight rate start (#1465): 2:00, 14:00 and 25:00. */
const phaseStarts = [2 * 60, laningEnd, 25 * 60] as const;

/**
 * The fights of two or more deaths that start in each phase, those with every
 * death in a lane, and the seconds played in it, over every game (#1465).
 */
function fightRate(games: readonly GameDigest[]): RealProPlays["fightRate"] {
	const rows = phaseStarts.map(() => [0, 0, 0] as [number, number, number]);
	for (const game of games) {
		phaseStarts.forEach((from, phase) => {
			const to = phaseStarts[phase + 1] ?? game.end;
			const row = rows[phase] as [number, number, number];
			row[2] += Math.max(0, Math.min(to, game.end) - from);
			for (const fight of fights(game)) {
				if (fight.deaths.length < 2 || fight.first < from || fight.first >= to)
					continue;
				row[0]++;
				if (inLane(game, fight.deaths)) row[1]++;
			}
		});
	}
	const [early = [0, 0, 0], mid = [0, 0, 0], late = [0, 0, 0]] = rows;
	return [early, mid, late];
}

/**
 * The seconds each team had the rival's base open (an inhibitor of it down)
 * without the reach of a push, and the inhibitors it took in them (#1474).
 */
function openBase(games: readonly GameDigest[]): RealProPlays["openBase"] {
	let inhibitors = 0;
	let seconds = 0;
	for (const game of games) {
		const up = playersUp(game);
		for (const team of [100, 200] as const) {
			const found = openBaseOf(game, up, team);
			inhibitors += found.inhibitors;
			seconds += found.seconds;
		}
	}
	return { inhibitors, seconds };
}

/** One team's seconds with the rival's base open without reach, and its inhibitors in them. */
function openBaseOf(
	game: GameDigest,
	up: PlayersUp,
	team: Team,
): RealProPlays["openBase"] {
	const taken = game.objectives
		.filter(([, kind, by]) => kind === "inhibitor" && by === team)
		.map(([second]) => second);
	const openWithoutReach = (second: number) =>
		taken.some(
			(fell) => fell < second && second - fell < rules.inhibitorRespawn,
		) && !hasReach(game, up, team, second);
	let seconds = 0;
	for (let second = 0; second < game.end; second++)
		if (openWithoutReach(second)) seconds++;
	return { inhibitors: taken.filter(openWithoutReach).length, seconds };
}

/**
 * Each team's first inhibitor, with the baron's buff or not, by its players
 * up against the rival's: more, as many and fewer (K19).
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function firstInhibitors(
	games: readonly GameDigest[],
): RealProPlays["firstInhibitors"] {
	const counts = { baron: [0, 0, 0], other: [0, 0, 0] };
	for (const game of games) {
		const up = playersUp(game);
		const seen = new Set<Team>();
		for (const [second, kind, team] of game.objectives) {
			if (kind !== "inhibitor" || seen.has(team)) continue;
			seen.add(team);
			const buffed = buffAge(game, team, second) !== undefined;
			const lead = up(team, second) - up(other(team), second);
			const row = buffed ? counts.baron : counts.other;
			const at = lead > 0 ? 0 : lead === 0 ? 1 : 2;
			row[at] = (row[at] ?? 0) + 1;
		}
	}
	return counts;
}

/** Fight from 14:00 with a winner whose deaths are this far into it. */
type Order = "first" | "interleaved" | "last";

function orderOf(deaths: GameDigest["deaths"], winner: Team): Order {
	const winners = deaths.map(([, pid]) => teamOf(pid) === winner);
	if (winners.lastIndexOf(true) < winners.indexOf(false)) return "first";
	if (winners.lastIndexOf(false) < winners.indexOf(true)) return "last";
	return "interleaved";
}

/**
 * The order and spacing of a fight's deaths, from 14:00 (#1467). Order: of
 * the fights where the winner lost players too, by how many the loser lost
 * (2, 3 and 4 or 5), whether the winner's deaths come first, between the
 * loser's or last. Spacing: the seconds between one death and the next in
 * every fight (0 to 15).
 */
function deathPacing(
	games: readonly GameDigest[],
): Pick<RealProPlays, "deathOrder" | "deathGaps"> {
	const orders = [2, 3, 4].map(() => [0, 0, 0]);
	const gaps = Array.from({ length: fightGap + 1 }, () => 0);
	const index: Record<Order, number> = { first: 0, interleaved: 1, last: 2 };
	for (const game of games)
		for (const fight of fights(game)) {
			if (fight.first < laningEnd) continue;
			fight.deaths.forEach(([second], i) => {
				const before = fight.deaths[i - 1];
				if (before)
					gaps[second - before[0]] = (gaps[second - before[0]] ?? 0) + 1;
			});
			const most = Math.max(fight.lost[100], fight.lost[200]);
			const least = Math.min(fight.lost[100], fight.lost[200]);
			if (least === 0 || least === most || most > 5) continue;
			const winner: Team = fight.lost[100] < fight.lost[200] ? 100 : 200;
			const row = orders[Math.min(most, 4) - 2] as number[];
			const at = index[orderOf(fight.deaths, winner)];
			row[at] = (row[at] ?? 0) + 1;
		}
	const [two = [], three = [], more = []] = orders;
	return { deathOrder: [two, three, more], deathGaps: gaps };
}

/**
 * The fights from 14:00 by how many the side that lost more lost (1 to 5),
 * counted by the other side's deaths (0 to as many). A side that lost more
 * than 5 (a respawn inside the fight) is left out.
 */
function trades(games: readonly GameDigest[]): RealProPlays["trades"] {
	const rows = [2, 3, 4, 5, 6].map((length) => Array.from({ length }, () => 0));
	for (const game of games)
		for (const fight of fights(game)) {
			if (fight.first < laningEnd) continue;
			const most = Math.max(fight.lost[100], fight.lost[200]);
			const least = Math.min(fight.lost[100], fight.lost[200]);
			const row = rows[most - 1];
			if (row) row[least] = (row[least] ?? 0) + 1;
		}
	const [one = [], two = [], three = [], four = [], five = []] = rows;
	return [one, two, three, four, five];
}

/**
 * As `trades`, the fights of two or more deaths from 2:00 to 14:00 that are
 * not all in a lane and have no gank kill (K20): the ganks make those
 * (#1535).
 */
function earlyTrades(games: readonly GameDigest[]): RealProPlays["trades"] {
	const rows = [2, 3, 4, 5, 6].map((length) => Array.from({ length }, () => 0));
	for (const game of games)
		for (const fight of fights(game)) {
			if (!isEarlySkirmish(game, fight.deaths)) continue;
			const most = Math.max(fight.lost[100], fight.lost[200]);
			const least = Math.min(fight.lost[100], fight.lost[200]);
			const row = rows[most - 1];
			if (row) row[least] = (row[least] ?? 0) + 1;
		}
	const [one = [], two = [], three = [], four = [], five = []] = rows;
	return [one, two, three, four, five];
}

type Bands = RealTimelines["bands"];

/** A side's dragons that give its soul; after it, the pit only spawns elders. */
const soulDragons = 4;

/**
 * K35 (plan 35): second of the first dragon and the first baron, and games
 * with a soul and with an elder. The digest does not tell the elder apart, so
 * a dragon taken once a side has its soul is the elder: no elemental drake
 * spawns after that.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function objectiveTimings(games: readonly GameDigest[]): Bands["k35"] {
	const first = { dragon: [] as number[], baron: [] as number[] };
	let souls = 0;
	let elders = 0;
	for (const game of games) {
		for (const kind of ["dragon", "baron"] as const) {
			const taken = game.objectives.find(([, k]) => k === kind);
			if (taken) first[kind].push(taken[0]);
		}
		const dragons = { 100: 0, 200: 0 };
		let soul = false;
		let elder = false;
		for (const [, kind, team] of game.objectives) {
			if (kind !== "dragon") continue;
			if (soul) elder = true;
			else if (++dragons[team] === soulDragons) soul = true;
		}
		if (soul) souls++;
		if (elder) elders++;
	}
	return {
		firstDragon: spread(first.dragon),
		firstBaron: spread(first.baron),
		soul: { games: souls, bp: bp(souls, games.length) },
		elder: { games: elders, bp: bp(elders, games.length) },
		dragonWait: dragonWaits(games),
		baron: baronTimings(games),
	};
}

/** One elemental dragon of a game, up until it falls or the game ends. */
interface DragonWait {
	readonly upSeconds: number;
	/** Of them, those inside the window of a won fight. */
	readonly censoredSeconds: number;
	readonly taken: boolean;
	/** Taken by either team inside such a window. */
	readonly censored: boolean;
	/** Taken by the winner of the fight, inside its window (K20). */
	readonly converted: boolean;
}

/**
 * The elemental dragons of a game in order: after a soul come the elders.
 *
 * A won fight, by either team, censors the 60 s after its last death (K20's
 * window): there a take without the fight cannot be told from a conversion.
 * Nothing in it counts for the chance: not the seconds the dragon is up, not
 * the winner's take, and not the loser's, whose seconds are out too. Windows
 * that overlap censor each second once, whoever won, and a window counts only
 * where the dragon is up: from its spawn until it falls or the game ends.
 */
function dragonsOf(game: GameDigest): DragonWait[] {
	const { first, respawn } = rules.objectives.dragon;
	const won = wonFights(game);
	/** The winners of the fights whose window `second` is in. */
	const winnersAt = (second: number) =>
		won
			.filter(
				({ fight }) =>
					second > fight.last && second <= fight.last + conversionWindow,
			)
			.map(({ winner }) => winner);
	/** A dragon up from `spawn` to `end`, where `team` takes it, if any. */
	const wait = (spawn: number, end: number, team?: Team): DragonWait => {
		const upSeconds = Math.max(end - spawn, 0);
		const seconds = Array.from({ length: upSeconds }, (_, i) => spawn + 1 + i);
		const winners = team === undefined ? [] : winnersAt(end);
		return {
			upSeconds,
			censoredSeconds: seconds.filter((at) => winnersAt(at).length > 0).length,
			taken: team !== undefined,
			censored: winners.length > 0,
			converted: winners.some((winner) => winner === team),
		};
	};
	const dragons = { 100: 0, 200: 0 };
	const waits: DragonWait[] = [];
	let spawn = first;
	for (const [second, kind, team] of game.objectives) {
		if (kind !== "dragon") continue;
		waits.push(wait(spawn, second, team));
		spawn = second + respawn;
		if (++dragons[team] === soulDragons) return waits;
	}
	if (spawn < game.end) waits.push(wait(spawn, game.end));
	return waits;
}

/**
 * Takes and seconds up, how many of each are censored, and the chance that an
 * up dragon falls within a minute without a won fight before, with a constant
 * rate over what is not: `1 - exp(-takes × 60 / seconds)`. Leaving out only
 * the takes would make it too low.
 */
function dragonChance(waits: readonly DragonWait[]) {
	const count = (of: (wait: DragonWait) => boolean) => waits.filter(of).length;
	const sum = (of: (wait: DragonWait) => number) =>
		waits.reduce((total, wait) => total + of(wait), 0);
	const taken = count((wait) => wait.taken);
	const upSeconds = sum((wait) => wait.upSeconds);
	const censored = {
		taken: count((wait) => wait.censored),
		seconds: sum((wait) => wait.censoredSeconds),
	};
	const exposed = upSeconds - censored.seconds;
	const perMinute =
		exposed > 0 ? 1 - Math.exp((-(taken - censored.taken) * 60) / exposed) : 0;
	return {
		taken,
		converted: count((wait) => wait.converted),
		upSeconds,
		censored,
		perMinuteBp: Math.round(10_000 * perMinute),
	};
}

/**
 * K35 (#1197, #1347): how long each dragon is up, from its spawn (or respawn,
 * the second the last one fell plus the rules' respawn) until it falls, or
 * until the game ends if nobody takes it; the first dragon apart from the
 * rest, up to the soul.
 */
function dragonWaits(games: readonly GameDigest[]): Bands["k35"]["dragonWait"] {
	const dragons = games.map(dragonsOf);
	return {
		first: dragonChance(dragons.flatMap((waits) => waits.slice(0, 1))),
		later: dragonChance(dragons.flatMap((waits) => waits.slice(1))),
	};
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function aggregate(games: readonly GameDigest[]): {
	/** Without K10, which needs the league of each game (`fullTeams`). */
	bands: Omit<Bands, "k10">;
	variety: RealTimelines["variety"];
	kills: RealTimelines["kills"];
	levelCurve: RealTimelines["levelCurve"];
	pace: RealTimelines["pace"];
	base: RealTimelines["base"];
} {
	const k19 = {
		baron: { taken: 0, more: 0, fewer: 0 },
		inhibitor: { taken: 0, more: 0, fewer: 0 },
		tower: { taken: 0, more: 0, fewer: 0 },
	};
	const margins = [
		{ fights: 0, converted: 0 },
		{ fights: 0, converted: 0 },
		{ fights: 0, converted: 0 },
	];
	const late = { fights: 0, closed: 0 };
	const nexus = { games: 0, threeOrMore: 0 };
	const durations: number[] = [];

	for (const game of games) {
		const away = absences(game);
		const alive = (team: Team, second: number) =>
			5 -
			away.filter(
				({ pid, from, to }) =>
					teamOf(pid) === team && from <= second && second < to,
			).length;
		for (const [second, kind, team] of game.objectives) {
			if (kind !== "baron" && kind !== "inhibitor" && kind !== "tower")
				continue;
			const entry = k19[kind];
			const mine = alive(team, second);
			const theirs = alive(other(team), second);
			entry.taken++;
			if (mine > theirs) entry.more++;
			else if (mine < theirs) entry.fewer++;
		}
		for (const { fight, winner, margin, taken } of wonFights(game)) {
			const bucket = margins[margin - 1] as (typeof margins)[number];
			bucket.fights++;
			if (taken) bucket.converted++;
			if (fight.first >= lateFrom && fight.lost[other(winner)] >= 4) {
				late.fights++;
				if (game.winner === winner && game.end - fight.last <= conversionWindow)
					late.closed++;
			}
		}
		nexus.games++;
		if (5 - alive(other(game.winner), game.end) >= 3) nexus.threeOrMore++;
		for (const { to, from } of away) durations.push(to - from);
	}

	durations.sort((a, b) => a - b);
	const band = (entry: { taken: number; more: number; fewer: number }) => ({
		...entry,
		moreBp: bp(entry.more, entry.taken),
		fewerBp: bp(entry.fewer, entry.taken),
	});
	const marginLabels = ["1", "2", "3+"] as const;
	const [m1, m2, m3] = margins.map((entry, index) => ({
		margin: marginLabels[index] as (typeof marginLabels)[number],
		fights: entry.fights,
		converted: entry.converted,
		bp: bp(entry.converted, entry.fights),
	}));
	return {
		bands: {
			k19: {
				baron: band(k19.baron),
				inhibitor: band(k19.inhibitor),
				tower: band(k19.tower),
			},
			k20: [m1, m2, m3] as Bands["k20"],
			k21: {
				lateFights: { ...late, bp: bp(late.closed, late.fights) },
				nexus: { ...nexus, bp: bp(nexus.threeOrMore, nexus.games) },
			},
			k22: {
				deaths: durations.length,
				p10: percentile(durations, 10),
				p50: percentile(durations, 50),
				p90: percentile(durations, 90),
			},
			k26: { chases: chases(games) },
			k35: objectiveTimings(games),
			k44: fightShape(games),
			k45: nexusLine(games),
			...nexusFall(games),
		},
		variety: { ...varietyAggregate(games), loneGanks: loneGanks(games) },
		kills: specialKills(games),
		levelCurve: levelCurve(games),
		pace: paceAggregate(games),
		base: {
			...baseAggregate(games),
			firstInhibitor: firstInhibitorDefenders(games),
		},
	};
}

/** Seconds after the winner's first inhibitor within which the game may end. */
const endWithin = [30, 60] as const;

/**
 * The winner's first inhibitor (plan 39, §9; #1220): the loser's players
 * alive when it falls, with the simulation's death timer, and the share of
 * those games that end within 30 and 60 s.
 */
function firstInhibitorDefenders(
	games: readonly GameDigest[],
): RealTimelines["base"]["firstInhibitor"] {
	const rows = Array.from({ length: 6 }, () => ({
		games: 0,
		end30: 0,
		end60: 0,
	}));
	let total = 0;
	for (const game of games) {
		const taken = game.objectives.find(
			([, kind, team]) => kind === "inhibitor" && team === game.winner,
		);
		if (!taken) continue;
		const [second] = taken;
		const loser = other(game.winner);
		const dead = absences(game).filter(
			({ pid, from, to }) =>
				teamOf(pid) === loser && from <= second && second < to,
		).length;
		const row = rows[5 - Math.min(5, dead)] as (typeof rows)[number];
		total++;
		row.games++;
		if (game.end - second <= endWithin[0]) row.end30++;
		if (game.end - second <= endWithin[1]) row.end60++;
	}
	return {
		games: total,
		byAlive: rows.map((row) => ({
			games: row.games,
			bp: bp(row.games, total),
			end30Bp: bp(row.end30, row.games),
			end60Bp: bp(row.end60, row.games),
		})) as RealTimelines["base"]["firstInhibitor"]["byAlive"],
	};
}

/** Window before the end in which a loser's death spoils an untouched base. */
const lastMinute = 60;

/**
 * K38 (plan 36) and K46 (plan 39): players alive on each side when the nexus
 * falls, with the simulation's death timer. Only shares of games: no game is
 * kept.
 */
function nexusFall(games: readonly GameDigest[]): Pick<Bands, "k38" | "k46"> {
	let fewer = 0;
	let fewWinners = 0;
	let untouchedLosers = 0;
	const loserDead = [0, 0, 0, 0, 0, 0];
	for (const game of games) {
		const away = absences(game);
		const loser = other(game.winner);
		const alive = (team: Team) =>
			5 -
			away.filter(
				({ pid, from, to }) =>
					teamOf(pid) === team && from <= game.end && game.end < to,
			).length;
		const winners = alive(game.winner);
		const losers = alive(loser);
		const dead = 5 - Math.max(0, losers);
		loserDead[dead] = (loserDead[dead] ?? 0) + 1;
		if (winners < losers) fewer++;
		if (winners <= 3 && losers >= 4) fewWinners++;
		if (
			losers === 5 &&
			!game.deaths.some(
				([second, pid]) =>
					teamOf(pid) === loser && game.end - second <= lastMinute,
			)
		)
			untouchedLosers++;
	}
	const share = (part: number) => ({ games: part, bp: bp(part, games.length) });
	return {
		k38: {
			games: games.length,
			fewer: share(fewer),
			fewWinners: share(fewWinners),
			untouchedLosers: share(untouchedLosers),
		},
		k46: {
			games: games.length,
			loserDead: loserDead.map(share) as Bands["k46"]["loserDead"],
		},
	};
}

/** Start of each K44 span, in minutes; the last one is open. */
const fightSpans = [14, 25] as const;

/**
 * K44 (plan 39): fights per 100 minutes of game in each span and their shape,
 * by the span of their first death.
 */
function fightShape(games: readonly GameDigest[]): Bands["k44"] {
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	return fightSpans.map((from, index) => {
		const start = from * 60;
		const next = fightSpans[index + 1];
		const stop = next === undefined ? Number.POSITIVE_INFINITY : next * 60;
		const shape = { clean: 0, trade: 0, even: 0, fourPlus: 0, five: 0 };
		let count = 0;
		let seconds = 0;
		for (const game of games) {
			seconds += Math.max(0, Math.min(game.end, stop) - start);
			for (const { first, lost } of fights(game)) {
				if (first < start || first >= stop) continue;
				count++;
				const fewer = Math.min(lost[100], lost[200]);
				const more = Math.max(lost[100], lost[200]);
				if (!fewer) shape.clean++;
				else if (fewer < more) shape.trade++;
				else shape.even++;
				if (more >= 4) shape.fourPlus++;
				if (more >= 5) shape.five++;
			}
		}
		return {
			from,
			fights: count,
			per100Minutes: seconds ? Math.round((count * 6000) / seconds) : 0,
			cleanBp: bp(shape.clean, count),
			tradeBp: bp(shape.trade, count),
			evenBp: bp(shape.even, count),
			fourPlusBp: bp(shape.fourPlus, count),
			fiveBp: bp(shape.five, count),
		};
	}) as Bands["k44"];
}

/** Start of each K45 duration bucket, in minutes; the last one is open. */
const lineBuckets = [0, 25, 30, 35, 40] as const;

/**
 * K45 (plan 39): seconds from the winner's last inhibitor to the nexus, in
 * the games where only two of the winner's towers (the nexus towers) fall in
 * between: nothing else, from either team.
 */
function nexusLine(games: readonly GameDigest[]): Bands["k45"] {
	const all: number[] = [];
	const byDuration = lineBuckets.map(() => [] as number[]);
	for (const game of games) {
		const line = cleanNexusLine(game);
		if (!line) continue;
		const { end } = game;
		const seconds = end - line[0];
		all.push(seconds);
		const bucket = lineBuckets.filter((from) => end >= from * 60).length - 1;
		byDuration[bucket]?.push(seconds);
	}
	return {
		all: spread(all),
		byDuration: byDuration.map((values, index) => ({
			from: lineBuckets[index] as number,
			...spread(values),
		})) as Bands["k45"]["byDuration"],
	};
}

/** Median level per role and minute (tenths), while at least 30 games last. */
function levelCurve(games: readonly GameDigest[]) {
	const curve: Record<(typeof roles)[number], number[]> = {
		top: [],
		jungle: [],
		mid: [],
		bot: [],
		support: [],
	};
	for (let minute = 1; minute <= maxCurveMinutes; minute++) {
		const alive = games.filter((game) => game.end >= minute * 60);
		if (alive.length < minCurveGames) break;
		roles.forEach((role, index) => {
			const levels = alive
				.flatMap((game) =>
					[index + 1, index + 6].map((pid) => levelAt(game, pid, minute * 60)),
				)
				.sort((a, b) => a - b);
			const middle = levels.length >> 1;
			curve[role].push(
				levels.length % 2
					? (levels[middle] as number) * 10
					: ((levels[middle - 1] as number) + (levels[middle] as number)) * 5,
			);
		});
	}
	return curve;
}

/** The leagues with timelines: the six of the snapshot except LPL. */
const withTimelines = leagues.filter(({ id }) => id !== "LPL");

/** A digest with the Leaguepedia game it comes from, to find its players. */
export interface TimelineGame {
	id: string;
	league: string;
	digest: GameDigest;
}

interface Page {
	digest: GameDigest | null;
}

function readPage(body: unknown): Page {
	const cached = (body as { digest?: GameDigest | null } | null)?.digest;
	if (cached && !("gold5" in cached && "goldEnd" in cached))
		throw new StaleCache("Timeline digest without team gold (#1113)");
	if (
		cached &&
		!(
			"kills" in cached &&
			"grubs" in cached &&
			"turrets" in cached &&
			"csEnd" in (cached.players ?? {})
		)
	)
		throw new StaleCache(
			"Timeline digest without kills, grubs, turrets or player detail (#1394, #1329)",
		);
	if (cached !== undefined) return { digest: cached };
	const pages = (body as { query?: { pages?: Record<string, unknown> } })?.query
		?.pages;
	const page = Object.values(pages ?? {})[0] as
		| {
				revisions?: {
					slots?: { main?: Record<string, string> };
					"*"?: string;
				}[];
		  }
		| undefined;
	const revision = page?.revisions?.[0];
	const text =
		revision?.slots?.main?.["*"] ??
		revision?.slots?.main?.content ??
		revision?.["*"];
	if (typeof text !== "string") return { digest: null };
	return { digest: digestTimeline(JSON.parse(text)) };
}

/**
 * Digests of the finished games of `season` before `through` (a UTC day, so
 * the list query changes daily and a game page never does). Pages that are
 * missing are skipped.
 */
export async function acquireTimelines(
	client: Client,
	season: number,
	through: string,
) {
	const rows = await client.cargo(
		"ScoreboardGames=SG,Tournaments=T,PostgameJsonMetadata=PJM",
		"T.League=League,PJM.TimelinePage=Page,SG.GameId=Game",
		`T.Year='${season}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList(
			"T.League",
			withTimelines.map(({ name }) => name),
		)} AND PJM.TimelinePage IS NOT NULL AND SG.DateTime_UTC < '${through}'`,
		"PJM.TimelinePage",
		{ join_on: "SG.OverviewPage=T.OverviewPage,SG.GameId=PJM.GameId" },
	);
	const counts: Record<string, number> = {};
	const games: TimelineGame[] = [];
	for (const row of rows) {
		const league = withTimelines.find(({ name }) => name === row.League);
		if (!league || !row.Page || !row.Game) continue;
		const { digest } = await client.get(
			wikiUrl({
				action: "query",
				prop: "revisions",
				rvprop: "content",
				rvslots: "main",
				titles: row.Page,
			}),
			readPage,
			(page) => page,
		);
		if (!digest) continue;
		games.push({ id: row.Game, league: league.id, digest });
		counts[league.id] = (counts[league.id] ?? 0) + 1;
	}
	return { games, counts: Object.fromEntries(Object.entries(counts).sort()) };
}

export function serializeTimelines(
	file:
		| RealTimelines
		| RealProPlays
		| RealProGanks
		| RealProEarly
		| RealProGold
		| RealProChampions
		| RealProTowers
		| RealProFights
		| RealProBase
		| RealProBarons
		| RealProPlates
		| RealProLeads,
) {
	return `${JSON.stringify(file, null, "\t")
		.replace(
			/\[\s+([\d,\s]+?)\s+\]/g,
			(_, list: string) => `[${list.replace(/\s+/g, " ")}]`,
		)
		// An object of numbers fits on one line too (#1535).
		.replace(
			/\{\s+((?:"[^"]+": -?\d+,?\s+)+)\}/g,
			(_, body: string) => `{ ${body.trim().replace(/,\s+/g, ", ")} }`,
		)}\n`;
}

interface TimelineOptions extends ClientOptions {
	/** Folder of the league snapshots; timelines.json is written next to them. */
	outputDir: string;
}

/**
 * The champions `pnpm data:champions` wrote: each pick's kind, for the roams
 * (E6), and its mobility and range (#1548). Without them every kind would quietly keep its role's rate, so a
 * missing file stops the run before any request (#1539).
 */
async function readChampions(outputDir: string) {
	const file = join(outputDir, "champions", "champions.json");
	const data = await readFile(file, "utf8").catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
			throw new Error(
				`${file} is missing: the roams need each champion's kind. Run pnpm data:champions first.`,
			);
		},
	);
	const champions: (RoamChampion & PickedChampion & { id: string })[] =
		JSON.parse(data);
	return champions;
}

export async function writeTimelines(
	options: TimelineOptions,
	season: number,
	through: string,
	client: Client,
) {
	const champions = await readChampions(options.outputDir);
	const { games, counts } = await acquireTimelines(client, season, through);
	const provenance = {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution:
			"Agregados de las timelines de Riot que guarda Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported. No se guardan datos por partida.",
		season,
	} as const;
	const digests = games.map(({ digest }) => digest);
	// All six leagues: LPL has no timelines, but its scoreboard stats count.
	const snapshots = await Promise.all(
		leagues.map(async ({ id }) =>
			realSnapshotSchema.parse(
				JSON.parse(
					await readFile(
						join(options.outputDir, `${id.toLowerCase()}.json`),
						"utf8",
					),
				),
			),
		),
	);
	const byId = new Map(champions.map((champion) => [champion.id, champion]));
	const plays: RealProPlays = {
		provenance,
		games: counts,
		...proPlays(digests, roamerKindsOf(games, snapshots, byId)),
	};
	const picks = mobilityPicksOf(games, snapshots, byId);
	const byChampion: RealProChampions = {
		provenance,
		games: counts,
		mobility: mobility(digests, picks),
		melee: melee(digests, picks),
	};
	const total = aggregate(digests);
	const file: RealTimelines = {
		provenance,
		games: counts,
		...total,
		bands: { k10: fullTeams(games), ...total.bands },
		roles: roleReference(games, snapshots),
	};
	await mkdir(options.outputDir, { recursive: true });
	await writeFile(
		join(options.outputDir, "timelines.json"),
		serializeTimelines(file),
	);
	await writeFile(
		join(options.outputDir, "pro-plays.json"),
		serializeTimelines(plays),
	);
	await writeFile(
		join(options.outputDir, "pro-champions.json"),
		serializeTimelines(byChampion),
	);
	// The gank moments, apart: pro-plays.json stays under 6,000 (#1535).
	await writeFile(
		join(options.outputDir, "pro-ganks.json"),
		serializeTimelines({
			provenance,
			games: counts,
			gankTrades: gankTrades(digests),
		}),
	);
	// When the early plays happen, apart for the same reason (#1301).
	await writeFile(
		join(options.outputDir, "pro-early.json"),
		serializeTimelines({
			provenance,
			games: counts,
			...earlyMinutes(digests),
		}),
	);
	// How much gold weighs by the clock (#1301).
	await writeFile(
		join(options.outputDir, "pro-gold.json"),
		serializeTimelines({
			provenance,
			games: counts,
			...goldWeights(games, snapshots),
		}),
	);
	// The lane towers' falls by exposed minute, apart for the same reason
	// (#1478), the first inhibitors after a big fight by the lanes open, the
	// base turrets an inhibitor follows (#1848).
	await writeFile(
		join(options.outputDir, "pro-towers.json"),
		serializeTimelines({
			provenance,
			games: counts,
			laneTowers: laneTowers(digests),
			baseTurretChain: baseTurretChain(digests),
			inhibitorFights: inhibitorFights(digests),
			openBaseDelays: openBaseDelays(digests),
		}),
	);
	// How they siege the base, apart for the same reason (#1951).
	await writeFile(
		join(options.outputDir, "pro-base.json"),
		serializeTimelines({
			provenance,
			games: counts,
			outerWithoutReach: outerWithoutReach(digests),
			baseWithoutReach: baseWithoutReach(digests),
			baronSieges: baronSieges(digests),
			baronTowers: baronTowers(digests),
			nexusSieges: nexusSieges(digests),
			pits: pitsAfterFight(digests),
			stolenBarons: stolenBarons(digests),
		}),
	);
	// The plates of the outer towers before 15:00, apart for the same reason (#2028).
	await writeFile(
		join(options.outputDir, "pro-plates.json"),
		serializeTimelines({
			provenance,
			games: counts,
			...earlyPlates(digests),
		}),
	);
	// How they take the baron, apart for the same reason (#2005).
	await writeFile(
		join(options.outputDir, "pro-barons.json"),
		serializeTimelines({
			provenance,
			games: counts,
			...baronTakes(digests),
			sameTeam: sameTeamBarons(digests),
			gold: baronGold(digests),
			holder: baronFights(digests),
		}),
	);
	// What they do with what they have won, apart for the same reason (#2073).
	await writeFile(
		join(options.outputDir, "pro-leads.json"),
		serializeTimelines({
			provenance,
			games: counts,
			closings: closings(digests),
			closingDefenders: closingDefenders(digests),
			firstInhibitors: inhibitorsWithNumbers(digests),
			innerTowers: innerTowers(digests),
			baronAfterFight: baronAfterFight(digests),
			baronAfterPick: baronAfterPick(digests),
			elder: elderEdge(digests),
		}),
	);
	// The fights' scores by phase, apart for the same reason (#1471).
	await writeFile(
		join(options.outputDir, "pro-fights.json"),
		serializeTimelines({
			provenance,
			games: counts,
			scores: fightScores(digests),
			rate: fightsBySpan(digests),
		}),
	);
	// Only each player's lane pressure percentile (#903), never a game.
	await writeFile(
		join(options.outputDir, "lane-pressure.json"),
		serializeLanePressure({
			provenance,
			players: lanePressureRows(games, snapshots),
		}),
	);
	// Only each player's 14:00 nature terms (plan 40), never a game.
	await writeFile(
		join(options.outputDir, "nature-timelines.json"),
		serializeNatureTimelines({
			provenance,
			players: natureTimelineRows(games, snapshots),
		}),
	);
	// Last season's stats (plan 42): sums per player and team, never a game.
	const stats = proStatRows(games, snapshots);
	const statsProvenance = {
		...provenance,
		attribution:
			"Sumas por jugador y equipo de los marcadores y las timelines de Riot que guarda Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported. No se guardan datos por partida.",
	};
	await writeFile(
		join(options.outputDir, "player-stats.json"),
		serializeProStats({ provenance: statsProvenance, players: stats.players }),
	);
	await writeFile(
		join(options.outputDir, "team-stats.json"),
		serializeProStats({ provenance: statsProvenance, teams: stats.teams }),
	);
	return { games: games.length, counts, oddities: stats.oddities };
}
