import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Role } from "./attributes.ts";
import { playerLeans, type ScoreboardMetric } from "./nature-stats.ts";
import type { NatureTimelineRow } from "./nature-timelines.ts";
import {
	AXES,
	type AxisId,
	byStrength,
	type Candidate,
	type ChampionTraits,
	existsIn,
	type Nature,
} from "./natures.ts";

// Plan 40 §3 «Asignación»: axis score = z among the players of the role with
// 20+ games × the axis reliability in the role × n / (n + 12). The primary is
// the highest; the secondary, the best of another axis from 0.5.

export type Metric =
	| ScoreboardMetric
	| "gold14Share"
	| "earlyDeaths"
	/** Expected distinct champions in 12 games. */
	| "pool";

export interface MeasuredPlayer {
	readonly role: Role;
	/** Games in the role. */
	readonly games: number;
	/** Leans over the role and league mean; the pool as it is. */
	readonly values: Partial<Record<Metric, number>>;
	readonly behindGames: number;
	/** Death share in the games behind at 14:00 over the role's mean. */
	readonly behindDeathLean?: number | undefined;
}

/** Each axis's figures, with their sign (plan 40 §3, «Ejes medidos»). */
const TERMS: Readonly<Record<AxisId, Partial<Record<Metric, 1 | -1>>>> = {
	resources: { goldShare: 1, gold14Share: 1, killShare: 1 },
	risk: { deathShare: 1, earlyDeaths: 1 },
	plays: { killParticipation: 1, playChampions: 1, csShare: -1 },
	engage: { playChampions: 1, killParticipation: 1, peelChampions: -1 },
	damage: { damagePerGold: 1 },
	pool: { pool: 1 },
};

/** Split-half reliability of each axis by role; only those from 0.5 are natures (D7). */
const RELIABILITY: Readonly<Record<AxisId, Partial<Record<Role, number>>>> = {
	resources: { top: 0.79, jungle: 0.68, mid: 0.78, bot: 0.8 },
	risk: { jungle: 0.67, mid: 0.7, bot: 0.65, support: 0.69 },
	plays: { top: 0.74, bot: 0.6 },
	engage: { support: 0.64 },
	damage: { top: 0.69, jungle: 0.75, mid: 0.62, bot: 0.55, support: 0.68 },
	pool: { top: 0.54, mid: 0.55 },
};

const REFERENCE_GAMES = 20;
const PRIOR_GAMES = 12;
const SECONDARY_FROM = 0.5;
/** Fewer games behind than this and the death share of all games decides. */
const BEHIND_GAMES = 4;

const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

type Scale = Partial<Record<Metric, { center: number; spread: number }>>;

/** Mean and spread of each metric among the role's players with 20+ games. */
function roleScale(players: readonly MeasuredPlayer[]): Scale {
	const reference = players.filter(({ games }) => games >= REFERENCE_GAMES);
	const scale: Scale = {};
	for (const terms of Object.values(TERMS)) {
		for (const metric of Object.keys(terms) as Metric[]) {
			const values = reference.flatMap(({ values: v }) => v[metric] ?? []);
			if (!values.length) continue;
			const center = mean(values);
			const spread = Math.sqrt(mean(values.map((v) => (v - center) ** 2)));
			scale[metric] = { center, spread: spread || 1 };
		}
	}
	return scale;
}

function axisScore(axis: AxisId, player: MeasuredPlayer, scale: Scale) {
	const reliability = RELIABILITY[axis][player.role] ?? 0;
	const terms = Object.entries(TERMS[axis]) as [Metric, 1 | -1][];
	const z = terms.flatMap(([metric, sign]) => {
		const value = player.values[metric];
		const stats = scale[metric];
		return value === undefined || !stats
			? []
			: (sign * (value - stats.center)) / stats.spread;
	});
	if (!z.length) return undefined;
	return (mean(z) * reliability * player.games) / (player.games + PRIOR_GAMES);
}

/** A weak side does not die more than the role when behind at 14:00 (P3). */
function holdsWhenBehind(player: MeasuredPlayer) {
	const lean =
		player.behindGames >= BEHIND_GAMES
			? player.behindDeathLean
			: player.values.deathShare;
	return lean === undefined || lean <= 0;
}

function natureOf(player: MeasuredPlayer, scale: Scale): Nature | undefined {
	const candidates = AXES.filter(existsIn(player.role)).flatMap(
		(axis): (Candidate & { axis: AxisId })[] => {
			const score = axisScore(axis.id, player, scale);
			if (score === undefined) return [];
			if (score >= 0)
				return [{ nature: axis.above, lean: score, axis: axis.id }];
			return axis.below
				? [{ nature: axis.below, lean: -score, axis: axis.id }]
				: [];
		},
	);
	const [first, ...rest] = candidates
		.filter(({ nature }) => nature !== "weakside" || holdsWhenBehind(player))
		.sort(byStrength);
	if (!first || first.lean <= 0) return undefined;
	const second = rest.find(
		({ axis, lean }) => axis !== first.axis && lean >= SECONDARY_FROM,
	);
	return second
		? { primary: first.nature, secondary: second.nature }
		: { primary: first.nature };
}

/**
 * The measured nature of each player, by the same key as `players`; undefined
 * when no axis leans either way, so the nature has to be estimated.
 */
export function measureNatures(
	players: ReadonlyMap<string, MeasuredPlayer>,
): Map<string, Nature | undefined> {
	const scales = new Map<Role, Scale>();
	const scaleOf = (role: Role) => {
		const known = scales.get(role);
		if (known) return known;
		const scale = roleScale(
			[...players.values()].filter((player) => player.role === role),
		);
		scales.set(role, scale);
		return scale;
	};
	return new Map(
		Array.from(players, ([key, player]) => [
			key,
			natureOf(player, scaleOf(player.role)),
		]),
	);
}

/**
 * The measured nature of each player and role of the snapshots, keyed
 * `player\0role`, with their games in the role: the scoreboard leans plus the
 * 14:00 terms of `timelines` where there are timelines.
 */
export function realNatures(
	snapshots: readonly RealSnapshot[],
	timelines: readonly NatureTimelineRow[],
	champions: ReadonlyMap<string, ChampionTraits>,
) {
	const fourteen = new Map(
		timelines.map((row) => [`${row.player}\u0000${row.role}`, row]),
	);
	const players = new Map(
		Array.from(
			playerLeans(snapshots, champions),
			([key, { role, games, leans, pool }]): [string, MeasuredPlayer] => {
				const row = fourteen.get(key);
				const values: MeasuredPlayer["values"] = {
					...leans,
					...(pool !== undefined && { pool }),
					...(row?.gold14Lean !== undefined && {
						gold14Share: row.gold14Lean / 10_000,
					}),
					...(row?.earlyDeathLean !== undefined && {
						earlyDeaths: row.earlyDeathLean / 100,
					}),
				};
				return [
					key,
					{
						role,
						games,
						values,
						behindGames: row?.behindGames ?? 0,
						behindDeathLean:
							row?.behindDeathLean === undefined
								? undefined
								: row.behindDeathLean / 10_000,
					},
				];
			},
		),
	);
	const natures = measureNatures(players);
	return new Map(
		Array.from(players, ([key, { games }]) => [
			key,
			{ games, nature: natures.get(key) },
		]),
	);
}
