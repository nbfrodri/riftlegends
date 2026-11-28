import { ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { compositionFor } from "./components/composition";
import { fearlessReserveFor } from "./components/fearless-reserve";
import { flexFor } from "./components/flex";
import { identityFor } from "./components/identity";
import { rivalsInRole, worstMatchup } from "./components/matchup";
import {
	counterPoints,
	keepableLanes,
	keepCost,
	orderPlan,
	securePoints,
} from "./components/side";
import { synergyWith } from "./components/synergy";
import {
	type Champion,
	indexContent,
	type Roster,
	selectedChampions,
} from "./content-index";
import type { AiContext } from "./context";
import { type Lane, openLanesFor, roleMask } from "./lanes";
import { canAssign } from "./positions";

/** What a free champion scores whatever the opponent picked last. */
interface Fixed {
	readonly champion: string;
	readonly candidate: Champion | undefined;
	readonly lanes: readonly Lane[];
	readonly synergy: number;
	readonly composition: number;
	readonly identity: number;
	readonly fearless: number;
	/** Roles worth a flex check, when the roster is trusted. */
	readonly flexRoles: readonly Role[] | undefined;
	readonly flexBound: number;
	/** No total above this: lets the search stop early. */
	readonly bound: number;
	baseFlex?: number;
}

const pools = new WeakMap<Roster, ReadonlySet<string>>();
/** The mains and secondaries of a roster. */
function poolsOf(roster: Roster | undefined): ReadonlySet<string> {
	if (!roster) return new Set();
	let ids = pools.get(roster);
	if (!ids) {
		const all = new Set<string>();
		for (const player of roster.values())
			for (const id of [...player.mains, ...player.secondary]) all.add(id);
		ids = all;
		pools.set(roster, ids);
	}
	return ids;
}

/** The entries by bound, highest first, read on demand: `at` past the last is undefined. */
function byBound(entries: readonly Fixed[]): (at: number) => Fixed | undefined {
	const heap = entries.map((_, i) => i);
	const above = (a: number, b: number) =>
		(entries[a] as Fixed).bound > (entries[b] as Fixed).bound;
	const sink = (from: number, size: number) => {
		let i = from;
		for (;;) {
			const left = 2 * i + 1;
			if (left >= size) return;
			const right = left + 1;
			const top =
				right < size && above(heap[right] as number, heap[left] as number)
					? right
					: left;
			if (!above(heap[top] as number, heap[i] as number)) return;
			[heap[i], heap[top]] = [heap[top] as number, heap[i] as number];
			i = top;
		}
	};
	for (let i = (heap.length >> 1) - 1; i >= 0; i--) sink(i, heap.length);
	let size = heap.length;
	const sorted: Fixed[] = [];
	return (at) => {
		while (sorted.length <= at && size > 0) {
			sorted.push(entries[heap[0] as number] as Fixed);
			size--;
			heap[0] = heap[size] as number;
			sink(0, size);
		}
		return sorted[at];
	};
}

/**
 * The best reply of the team in `base` once the rival has also picked `last`.
 * The same total as `pickTotal(pickScorer(...))` for every free champion and
 * the same tie rule, but what the rival's last pick cannot change is worked
 * out once for all of them, and the search stops when no champion left can beat
 * the best one found.
 */
export function replyScorer(base: AiContext, free: readonly string[]) {
	const index = indexContent(base.content);
	const own = base.picks[base.team] ?? [];
	const enemy = base.picks[base.rival] ?? [];
	const allies = selectedChampions(own, index.champions);
	const roster = index.rosters.get(base.team);
	const trusted = roster?.size === ROLES.length;
	const baseUnavailable = new Set([
		...own,
		...enemy,
		...base.bans.filter((b) => b !== null),
	]);
	const liveOwn = own.filter((id) => !base.bans.includes(id));
	const synergyOf = synergyWith(index, liveOwn, []);
	const composition = compositionFor(allies);
	const identity = identityFor(base.content.identities, allies);
	const fearlessOf = fearlessReserveFor(base);
	const takeable = roleMask((role) => canAssign(allies, role));
	const openLanes = openLanesFor(index, base.team, takeable);
	const plan = orderPlan(base);
	const keepable = plan === "keep" ? keepableLanes(allies) : undefined;
	const poolIds = poolsOf(roster);

	const fixed: Fixed[] = free.map((champion) => {
		const candidate = index.champions.get(champion);
		if (!candidate) {
			return {
				champion,
				candidate,
				lanes: [],
				synergy: 0,
				composition: 0,
				identity: 0,
				fearless: 0,
				flexRoles: undefined,
				flexBound: 0,
				bound: 0,
			};
		}
		const open = openLanes(champion);
		const { lanes } = open;
		const flexRoles = trusted && lanes.length > 1 ? open.roles : undefined;
		const trustedRoles = flexRoles ? open.trusted : 0;
		const flexBound = trustedRoles > 1 ? (trustedRoles - 1) * 2 * SCALE : 0;
		const laneBound = open.laneTop;
		const matchupBound = open.matchupTop;
		const metaBound = open.metaTop;
		const synergy = synergyOf(champion);
		const compositionPoints = composition(candidate);
		const identityPoints = identity(candidate);
		const fearless = fearlessOf(candidate);
		// Keeping a lane only costs points, so it adds nothing to the bound.
		const sideBound =
			plan === "secure"
				? securePoints(flexBound, metaBound)
				: plan === "counter"
					? matchupBound
					: 0;
		return {
			champion,
			candidate,
			lanes,
			synergy,
			composition: compositionPoints,
			identity: identityPoints,
			fearless,
			flexRoles,
			flexBound,
			bound:
				laneBound +
				flexBound +
				sideBound +
				synergy +
				compositionPoints +
				identityPoints +
				fearless,
		};
	});
	// Best bound first, so the search ends as soon as the next one cannot win.
	// The search reads only the first few, so they are taken from a heap as
	// it needs them; champions with the same bound may come in any order,
	// since the winner is the best total with ties by id whatever the order.
	const order = byBound(fixed);

	let flexBase: ReturnType<typeof flexFor> | undefined;

	/** The best reply when the rival's last pick is `last`; undefined without a free champion. */
	return (last: string): string | undefined => {
		const rivals = selectedChampions([...enemy, last], index.champions);
		const sharing = new Map<Role, readonly Champion[]>();
		const rivalsIn = (role: Role) => {
			let list = sharing.get(role);
			if (!list) {
				list = rivalsInRole(rivals, role);
				sharing.set(role, list);
			}
			return list;
		};
		const keep = keepable ? keepCost(keepable, rivals) : undefined;
		const lastInPools = poolIds.has(last);
		let lastFlex: ReturnType<typeof flexFor> | undefined;
		let best: string | undefined;
		let bestTotal = Number.MIN_SAFE_INTEGER;
		for (let at = 0; ; at++) {
			const item = order(at);
			if (!item) break;
			// One point of margin keeps rounding of the bound from ever pruning a winner.
			if (best !== undefined && item.bound + 1 < bestTotal) break;
			if (item.champion === last) continue;
			let laneBest = Number.MIN_SAFE_INTEGER;
			let laneMeta = 0;
			let laneComfort = 0;
			let laneMatchup = 0;
			let laneKeep = 0;
			for (const lane of item.lanes) {
				const matchup = worstMatchup(lane.row, rivalsIn(lane.role));
				const keepPoints = keep?.(lane.role) ?? 0;
				const total = lane.meta + lane.comfort + matchup + keepPoints;
				if (total > laneBest) {
					laneMeta = lane.meta;
					laneComfort = lane.comfort;
					laneMatchup = matchup;
					laneKeep = keepPoints;
					laneBest = total;
				}
			}
			let flexPoints = 0;
			if (item.flexRoles && item.candidate) {
				if (lastInPools) {
					lastFlex ??= flexFor(
						allies,
						roster,
						new Set([...baseUnavailable, last]),
					);
					flexPoints = lastFlex(item.candidate, item.flexRoles);
				} else {
					flexBase ??= flexFor(allies, roster, baseUnavailable);
					item.baseFlex ??= flexBase(item.candidate, item.flexRoles);
					flexPoints = item.baseFlex;
				}
			}
			const firstPick =
				plan === "secure" ? securePoints(flexPoints, laneMeta) : 0;
			const lastPick =
				plan === "counter"
					? counterPoints(laneMatchup)
					: plan === "keep"
						? laneKeep
						: 0;
			// The order of the sum is the one of `pickTotal`.
			const total =
				laneMeta +
				laneComfort +
				laneMatchup +
				item.synergy +
				item.composition +
				flexPoints +
				item.identity +
				item.fearless +
				firstPick +
				lastPick;
			if (
				total > bestTotal ||
				(total === bestTotal && (best === undefined || item.champion < best))
			) {
				best = item.champion;
				bestTotal = total;
			}
		}
		return best;
	};
}
