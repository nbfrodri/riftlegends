import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Role } from "./attributes.ts";
import type { ChampionTraits } from "./natures.ts";
import { groupBy } from "./normalization.ts";

// Plan 40 §3, «Datos y método»: each game's figures of a player as shares of
// their team, minus the mean of their role and league, averaged per player
// and role. Only these per-player means leave this module.

type Game = RealSnapshot["games"][number];

/** Per-game figures the scoreboard gives; the 14:00 ones come from the timelines. */
const SCOREBOARD = [
	"goldShare",
	"killShare",
	"deathShare",
	"killParticipation",
	"csShare",
	"damagePerGold",
	"playChampions",
	"peelChampions",
] as const;
export type ScoreboardMetric = (typeof SCOREBOARD)[number];

/** Engage, pick, hook or dive champions play for plays; peel or enchanter ones protect. */
const PLAY_KINDS = new Set(["engage", "pick", "hook", "dive"]);
const PEEL_KINDS = new Set(["peel", "enchanter"]);
/** A lean is the mean of at least this many games. */
const MIN_LEAN_GAMES = 3;
/** The pool is the expected distinct champions in this many games. */
const POOL_GAMES = 12;

export interface ScoreboardRow {
	readonly game: string;
	readonly league: string;
	readonly player: string;
	readonly role: Role;
	readonly champion: string;
	readonly metrics: Partial<Record<ScoreboardMetric, number | undefined>>;
}

const share = (part: number, whole: number) =>
	whole > 0 ? part / whole : undefined;

/** The lines of a game with all their figures, or none if any line lacks one. */
function completeLines(game: Game) {
	const lines = game.lines.flatMap(
		({ role, champion, gold, kills, deaths, assists, cs, ...rest }) => {
			const damage = rest.damageToChampions;
			if (!role || !champion) return [];
			if ([gold, kills, deaths, assists, cs, damage].includes(undefined))
				return [];
			return [
				{
					team: rest.team,
					player: rest.player,
					role,
					champion,
					gold: gold ?? 0,
					kills: kills ?? 0,
					deaths: deaths ?? 0,
					assists: assists ?? 0,
					cs: cs ?? 0,
					damage: damage ?? 0,
				},
			];
		},
	);
	return game.lengthSeconds && lines.length === 10 ? lines : [];
}

/** Every complete line of the snapshots with its per-game figures. */
export function scoreboardRows(
	snapshots: readonly RealSnapshot[],
	champions: ReadonlyMap<string, ChampionTraits>,
): ScoreboardRow[] {
	return snapshots.flatMap((snapshot) =>
		snapshot.games.flatMap((game) => {
			const lines = completeLines(game);
			const teams = groupBy(lines, (line) => line.team);
			return lines.map((line) => {
				const team = teams.get(line.team) ?? [];
				const total = (key: "gold" | "kills" | "deaths" | "cs" | "damage") =>
					team.reduce((sum, mate) => sum + mate[key], 0);
				const champion = champions.get(line.champion);
				const kinds = [
					...(champion?.archetypes ?? []),
					...(champion?.kit ?? []),
				];
				const goldShare = share(line.gold, total("gold"));
				const damageShare = share(line.damage, total("damage"));
				const metrics: ScoreboardRow["metrics"] = {
					goldShare,
					killShare: share(line.kills, total("kills")),
					deathShare: share(line.deaths, total("deaths")),
					killParticipation: share(line.kills + line.assists, total("kills")),
					csShare: share(line.cs, total("cs")),
					damagePerGold:
						damageShare !== undefined && goldShare
							? damageShare / goldShare
							: undefined,
					playChampions: Number(kinds.some((kind) => PLAY_KINDS.has(kind))),
					peelChampions: Number(kinds.some((kind) => PEEL_KINDS.has(kind))),
				};
				return {
					game: game.id,
					league: snapshot.league.id,
					player: line.player,
					role: line.role,
					champion: line.champion,
					metrics,
				};
			});
		}),
	);
}

const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

/** The mean of each metric over the rows of each role and league. */
export function roleLeagueMeans<Metric extends string>(
	rows: readonly {
		league: string;
		role: Role;
		metrics: Partial<Record<Metric, number | undefined>>;
	}[],
	metrics: readonly Metric[],
) {
	const means = new Map<string, Partial<Record<Metric, number>>>();
	for (const [key, group] of groupBy(
		rows,
		(row) => `${row.role}\u0000${row.league}`,
	)) {
		const entry: Partial<Record<Metric, number>> = {};
		for (const metric of metrics) {
			const values = group.flatMap((row) => row.metrics[metric] ?? []);
			if (values.length) entry[metric] = mean(values);
		}
		means.set(key, entry);
	}
	return (role: Role, league: string, metric: Metric) =>
		means.get(`${role}\u0000${league}`)?.[metric];
}

/** Each metric of `rows` minus the mean of its role and league, averaged. */
export function meanLeans<Metric extends string>(
	rows: readonly {
		league: string;
		role: Role;
		metrics: Partial<Record<Metric, number | undefined>>;
	}[],
	metrics: readonly Metric[],
	meanOf: (role: Role, league: string, metric: Metric) => number | undefined,
) {
	const leans: Partial<Record<Metric, number>> = {};
	for (const metric of metrics) {
		const values = rows.flatMap(({ role, league, metrics: figures }) => {
			const value = figures[metric];
			const center = meanOf(role, league, metric);
			return value === undefined || center === undefined ? [] : value - center;
		});
		if (values.length >= MIN_LEAN_GAMES) leans[metric] = mean(values);
	}
	return leans;
}

/**
 * Expected distinct champions in `POOL_GAMES` games drawn from these, without
 * replacement: it does not grow with the games played. Undefined with fewer.
 */
export function expectedDistinct(champions: readonly string[]) {
	const total = champions.length;
	if (total < POOL_GAMES) return undefined;
	let distinct = 0;
	for (const played of groupBy(champions, (id) => id).values()) {
		let missed = 1;
		for (let i = 0; i < POOL_GAMES; i++)
			missed *= (total - played.length - i) / (total - i);
		distinct += 1 - Math.max(0, missed);
	}
	return distinct;
}

export interface PlayerLeans {
	readonly role: Role;
	/** Complete games in the role. */
	readonly games: number;
	readonly leans: Partial<Record<ScoreboardMetric, number>>;
	readonly pool: number | undefined;
}

/** Leans of each player in each role, keyed `player\0role`. */
export function playerLeans(
	snapshots: readonly RealSnapshot[],
	champions: ReadonlyMap<string, ChampionTraits>,
): Map<string, PlayerLeans> {
	const rows = scoreboardRows(snapshots, champions);
	const meanOf = roleLeagueMeans(rows, SCOREBOARD);
	const result = new Map<string, PlayerLeans>();
	for (const [key, group] of groupBy(
		rows,
		(row) => `${row.player}\u0000${row.role}`,
	)) {
		const [{ role }] = group as [ScoreboardRow, ...ScoreboardRow[]];
		result.set(key, {
			role,
			games: group.length,
			leans: meanLeans(group, SCOREBOARD, meanOf),
			pool: expectedDistinct(group.map((row) => row.champion)),
		});
	}
	return result;
}
