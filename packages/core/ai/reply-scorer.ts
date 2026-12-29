import type { Role } from "@rift-legends/contracts";
import {
	type Champion,
	indexContent,
	type Roster,
	selectedChampions,
} from "../content/content-index";
import {
	type LanePoints,
	lanePoints,
	readBestLane,
} from "./components/best-lane";
import { flexFor } from "./components/flex";
import { rivalsByRole } from "./components/matchup";
import {
	firstPickPoints,
	keepableLanes,
	keepCost,
	lastPickPoints,
	type OrderPlan,
	orderPlan,
} from "./components/side";
import type { AiContext } from "./context";
import { type FixedPart, fixedParts } from "./fixed-parts";
import { highestFirst } from "./heap";

/** A free champion of the search, with its flex once the rival's last pick is not in the pools. */
interface Fixed extends FixedPart {
	readonly champion: string;
	baseFlex?: number;
}

type FlexOf = (
	item: Fixed,
	candidate: Champion,
	roles: readonly Role[],
) => number;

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
	const next = highestFirst(entries.map((entry) => entry.bound));
	const sorted: Fixed[] = [];
	return (at) => {
		for (let i = sorted.length; i <= at; i++) {
			const index = next();
			if (index === undefined) break;
			sorted.push(entries[index] as Fixed);
		}
		return sorted[at];
	};
}

/** The tie rule of every search: the best total and, on a tie, the first id. */
export const beats = (
	champion: string,
	total: number,
	best: string | undefined,
	bestTotal: number,
) =>
	total > bestTotal ||
	(total === bestTotal && (best === undefined || champion < best));

/** What `pickTotal` gives, summed in its order. */
function replyTotal(
	plan: OrderPlan,
	item: Fixed,
	lane: LanePoints,
	flexOf: FlexOf,
) {
	const flex =
		item.flexRoles && item.candidate
			? flexOf(item, item.candidate, item.flexRoles)
			: 0;
	return (
		lane.meta +
		lane.comfort +
		lane.matchup +
		item.synergy +
		item.composition +
		flex +
		item.identity +
		item.fearless +
		firstPickPoints(plan, flex, lane.meta) +
		lastPickPoints(plan, lane.matchup, lane.keep) +
		item.sideObjectives
	);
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
	const baseUnavailable = new Set([
		...own,
		...enemy,
		...base.bans.filter((b) => b !== null),
	]);
	const plan = orderPlan(base);
	const keepable = plan === "keep" ? keepableLanes(allies) : undefined;
	const poolIds = poolsOf(roster);
	const parts = fixedParts(base);
	const fixed: Fixed[] = free.map((champion) => ({
		...parts(champion),
		champion,
	}));
	// Best bound first, so the search ends as soon as the next one cannot win.
	// The search reads only the first few, so they are taken from a heap as
	// it needs them; champions with the same bound may come in any order,
	// since the winner is the best total with ties by id whatever the order.
	const order = byBound(fixed);

	let flexBase: ReturnType<typeof flexFor> | undefined;
	const baseFlex: FlexOf = (item, candidate, roles) => {
		flexBase ??= flexFor(allies, roster, baseUnavailable);
		item.baseFlex ??= flexBase(candidate, roles);
		return item.baseFlex;
	};
	/** The flex of each champion once `last` is not in the pools. */
	const flexWithout = (last: string): FlexOf => {
		if (!poolIds.has(last)) return baseFlex;
		let lastFlex: ReturnType<typeof flexFor> | undefined;
		return (_item, candidate, roles) => {
			lastFlex ??= flexFor(allies, roster, new Set([...baseUnavailable, last]));
			return lastFlex(candidate, roles);
		};
	};
	const lane = lanePoints();

	/** The best reply when the rival's last pick is `last`; undefined without a free champion. */
	return (last: string): string | undefined => {
		const rivals = selectedChampions([...enemy, last], index.champions);
		const rivalsIn = rivalsByRole(rivals);
		const keep = keepable ? keepCost(keepable, rivals) : undefined;
		const flexOf = flexWithout(last);
		let best: string | undefined;
		let bestTotal = Number.MIN_SAFE_INTEGER;
		let at = 0;
		for (let item = order(at); item; item = order(++at)) {
			// One point of margin keeps rounding of the bound from ever pruning a winner.
			if (best !== undefined && item.bound + 1 < bestTotal) break;
			if (item.champion === last) continue;
			readBestLane(lane, item.lanes, rivalsIn, keep);
			const total = replyTotal(plan, item, lane, flexOf);
			if (beats(item.champion, total, best, bestTotal)) {
				best = item.champion;
				bestTotal = total;
			}
		}
		return best;
	};
}
