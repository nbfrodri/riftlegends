import type { ROLES } from "@rift-legends/contracts";
import type { championProfile } from "./curated-champions.ts";

type Role = (typeof ROLES)[number];
export const roles = [
	"top",
	"jungle",
	"mid",
	"bot",
	"support",
] as const satisfies typeof ROLES;
type Profile = ReturnType<typeof championProfile>;
/** Share of each role's champions per tier (cumulative cuts are rounded half up). */
const quotas = [
	["S+", 3],
	["S", 8],
	["A", 17],
	["B", 27],
	["C", 30],
	["D", 15],
] as const;
export type Tier = (typeof quotas)[number][0];
/** Weighted picks in a role under which a champion cannot rank above B. */
export const SMALL_SAMPLE = 8;
const topSmallTier = quotas.findIndex(([tier]) => tier === "B");

interface Ranked {
	id: string;
	score: number;
	samples: number;
}

/** Fixed-point scale of `power` (decision of plan 05): 10,000 is 100 % presence. */
const POWER_SCALE = 10000;

/**
 * Order of one role: by score, ties by id. A small sample never takes a slot
 * above B: it yields it to the next sampled champion, so the quotas hold.
 */
function roleOrder(rows: readonly Ranked[]) {
	const sorted = [...rows].sort(
		(a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	);
	const aboveB = quotas
		.slice(0, topSmallTier)
		.reduce((sum, [, share]) => sum + share, 0);
	const slots = Math.floor((sorted.length * aboveB + 50) / 100);
	const top: Ranked[] = [];
	const rest: Ranked[] = [];
	for (const row of sorted) {
		if (top.length < slots && row.samples >= SMALL_SAMPLE) top.push(row);
		else rest.push(row);
	}
	return [...top, ...rest];
}

/**
 * `power` of each row in role order: the presence score in fixed point,
 * nudged by the fewest points needed so that sorting it (ties by id) gives
 * back the same order. A displaced small sample drops below the row before it;
 * a run of ties at 0 lifts the rows above it instead.
 */
function orderedPower(order: readonly Ranked[]) {
	const inverted = (upper: Ranked, lower: Ranked) =>
		lower.id < upper.id ? 1 : 0;
	const power = order.map(({ score }) =>
		Math.min(POWER_SCALE, Math.max(0, Math.round((score * POWER_SCALE) / 100))),
	);
	for (let i = 1; i < order.length; i++)
		power[i] = Math.max(
			0,
			Math.min(
				power[i] as number,
				(power[i - 1] as number) -
					inverted(order[i - 1] as Ranked, order[i] as Ranked),
			),
		);
	for (let i = order.length - 2; i >= 0; i--)
		power[i] = Math.max(
			power[i] as number,
			(power[i + 1] as number) +
				inverted(order[i] as Ranked, order[i + 1] as Ranked),
		);
	if (power.some((value) => value > POWER_SCALE))
		throw new Error("No power left to order the role");
	return power;
}

/**
 * Tier and power of each champion of one role (#401, #992). Tiers follow the
 * quotas over the role order; with too few sampled champions to fill the
 * slots above B, a small sample is still capped at B.
 */
export function rankPower(rows: readonly Ranked[]) {
	const ranked = new Map<string, { tier: Tier; power: number }>();
	const order = roleOrder(rows);
	const power = orderedPower(order);
	let cumulative = 0;
	let next = 0;
	for (const [index, [tier, share]] of quotas.entries()) {
		cumulative += share;
		const end = Math.floor((order.length * cumulative + 50) / 100);
		for (; next < end; next++) {
			const row = order[next];
			if (!row) continue;
			const capped = row.samples < SMALL_SAMPLE && index < topSmallTier;
			ranked.set(row.id, {
				tier: capped ? "B" : tier,
				power: power[next] as number,
			});
		}
	}
	return ranked;
}

/** Tiers of one role: same score for all, assigned by quota, ties broken by id. */
export function rankTiers(rows: readonly Ranked[]) {
	return new Map([...rankPower(rows)].map(([id, { tier }]) => [id, tier]));
}
const proStyles = new Set([
	"engage",
	"peel",
	"utility",
	"tank",
	"pick",
	"poke",
]);

export interface Presence {
	picks: number;
	bans: number;
	roles: Map<Role, number>;
}

export interface SeasonPresence {
	year: number;
	games: number;
	champions: Map<string, Presence>;
}

export function recordPick(
	season: SeasonPresence,
	id: string,
	role?: Role,
	count = 1,
) {
	const presence = countsFor(season, id);
	presence.picks += count;
	if (role) presence.roles.set(role, (presence.roles.get(role) ?? 0) + count);
}

export function countsFor(season: SeasonPresence, id: string): Presence {
	const existing = season.champions.get(id);
	if (existing) return existing;
	const counts = { picks: 0, bans: 0, roles: new Map<Role, number>() };
	season.champions.set(id, counts);
	return counts;
}

export function tierSeasons(
	seasons: Iterable<SeasonPresence>,
	current: number,
) {
	return [...seasons]
		.filter(
			({ year, games }) => games > 0 && year <= current && year >= current - 2,
		)
		.sort((a, b) => a.year - b.year)
		.map((season) => ({ ...season, weight: 0.5 ** (current - season.year) }));
}

export function scorePositions(
	id: string,
	profile: Profile,
	seasons: ReturnType<typeof tierSeasons>,
) {
	const first = seasons.find(
		({ champions }) => (champions.get(id)?.picks ?? 0) > 0,
	);
	const window = first ? seasons.filter(({ year }) => year >= first.year) : [];
	const weights = window.reduce((sum, { weight }) => sum + weight, 0);
	const picks = window.reduce(
		(sum, { champions, weight }) =>
			sum + (champions.get(id)?.picks ?? 0) * weight,
		0,
	);
	const prior =
		profile.estimate === "class" ||
		profile.roles.length > 1 ||
		profile.kit.includes("competitive") ||
		profile.archetypes.some((style) => proStyles.has(style))
			? 0.5
			: 0.1;
	const roleOrder = [...new Set([...profile.roles, ...roles])];

	const observed = roleOrder.map((role) => {
		let samples = 0;
		let presence = 0;
		for (const { champions, weight, games } of window) {
			const row = champions.get(id);
			const rolePicks = row?.roles.get(role) ?? 0;
			if (!row || rolePicks === 0) continue;
			samples += rolePicks * weight;
			presence +=
				weight *
				((100 * (row.picks + row.bans)) / games) *
				(rolePicks / row.picks);
		}
		const score =
			((weights ? presence / weights : 0) * samples + 3 * prior) /
			(samples + 3);
		return { role, score, samples };
	});
	return observed
		.filter(
			({ role, samples }) =>
				profile.roles.includes(role) || (samples > 0 && samples * 20 >= picks),
		)
		.sort((a, b) => b.samples - a.samples)
		.map(({ role, score, samples }) => ({ role, score, samples }));
}
