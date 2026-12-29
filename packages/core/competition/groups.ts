import { abs, max } from "../math/int";
import { type Fixture, type Matchday, roundRobin } from "./round-robin";

export { computeGroupStandings } from "./group-standings";

export interface GroupTeam {
	readonly id: string;
	/** Teams of one region avoid sharing a group when there is an alternative. */
	readonly region?: string;
}

export interface GroupOptions {
	readonly count: number;
	/** Team count per group (LPL: 8 and 6). Defaults to as even as possible, larger groups first. */
	readonly sizes?: readonly number[];
}

/** Group indexes in the order the snake hands out places, skipping full groups. */
function snakeSlots(sizes: readonly number[]): number[] {
	const slots: number[] = [];
	const rows = sizes.reduce(max);
	for (let row = 0; row < rows; row++) {
		const order = sizes.map((_, group) => group);
		if (row % 2 === 1) order.reverse();
		for (const group of order) {
			if (row < (sizes[group] as number)) slots.push(group);
		}
	}
	return slots;
}

/**
 * Splits seeded teams (best first) into groups with a snake: 1, 2, 2, 1, 1, 2...
 * Then teams of the same region are swapped apart where that helps (see
 * `separateRegions`). Without regions this is the plain snake.
 */
export function assignGroups(
	teams: readonly GroupTeam[],
	options: GroupOptions,
): string[][] {
	const { count } = options;
	if (!Number.isInteger(count) || count < 1 || count > teams.length) {
		throw new RangeError(
			`Cannot make ${count} groups of ${teams.length} teams`,
		);
	}
	if (new Set(teams.map((team) => team.id)).size !== teams.length) {
		throw new RangeError("Team ids must be unique");
	}
	const sizes =
		options.sizes ??
		Array.from(
			{ length: count },
			(_, group) =>
				(teams.length - (teams.length % count)) / count +
				(group < teams.length % count ? 1 : 0),
		);
	if (
		sizes.length !== count ||
		sizes.some((size) => !Number.isInteger(size) || size < 1) ||
		sizes.reduce((sum, size) => sum + size, 0) !== teams.length
	) {
		throw new RangeError(
			"Group sizes must be positive and add up to the teams",
		);
	}

	const groups: GroupTeam[][] = sizes.map(() => []);
	for (const [index, group] of snakeSlots(sizes).entries()) {
		(groups[group] as GroupTeam[]).push(teams[index] as GroupTeam);
	}
	separateRegions(groups, new Map(teams.map((team, seed) => [team.id, seed])));
	return groups.map((group) => group.map((team) => team.id));
}

const replaceAt = (group: GroupTeam[], index: number, team: GroupTeam) =>
	group.map((current, at) => (at === index ? team : current));

/** Pairs of teams from the same region sharing a group. */
function sameRegionPairs(group: readonly GroupTeam[]): number {
	const counts = new Map<string, number>();
	for (const { region } of group) {
		if (region !== undefined) counts.set(region, (counts.get(region) ?? 0) + 1);
	}
	let pairs = 0;
	for (const count of counts.values()) pairs += (count * (count - 1)) / 2;
	return pairs;
}

interface Swap {
	/** Group and place of each of the two teams. */
	readonly from: readonly [number, number];
	readonly to: readonly [number, number];
	/** Same-region pairs it removes. */
	readonly gain: number;
	/** Between the two seeds. */
	readonly distance: number;
}

function* swaps(
	groups: readonly GroupTeam[][],
	seedOf: ReadonlyMap<string, number>,
): Generator<Swap> {
	for (const [g, one] of groups.entries()) {
		for (const [offset, other] of groups.slice(g + 1).entries()) {
			const before = sameRegionPairs(one) + sameRegionPairs(other);
			for (const [i, x] of one.entries()) {
				for (const [j, y] of other.entries()) {
					yield {
						from: [g, i],
						to: [g + 1 + offset, j],
						gain:
							before -
							sameRegionPairs(replaceAt(one, i, y)) -
							sameRegionPairs(replaceAt(other, j, x)),
						distance: abs(
							(seedOf.get(x.id) as number) - (seedOf.get(y.id) as number),
						),
					};
				}
			}
		}
	}
}

/**
 * The swap that lowers the same-region pairs most and, on a tie, the one that
 * moves the seeds the least; none if every swap leaves them as they are.
 */
function bestSwap(
	groups: readonly GroupTeam[][],
	seedOf: ReadonlyMap<string, number>,
) {
	let best: Swap | undefined;
	for (const swap of swaps(groups, seedOf)) {
		const bestGain = best?.gain ?? 0;
		const isCloser = best !== undefined && swap.distance < best.distance;
		if (swap.gain > bestGain || (swap.gain === bestGain && isCloser))
			best = swap;
	}
	return best;
}

/**
 * Swaps teams between groups while a swap helps, so the snake survives wherever
 * regions do not clash. The result is never worse than the snake it starts from.
 */
function separateRegions(
	groups: GroupTeam[][],
	seedOf: ReadonlyMap<string, number>,
): void {
	let swap = bestSwap(groups, seedOf);
	while (swap) {
		const [g, i] = swap.from;
		const [h, j] = swap.to;
		const x = (groups[g] as GroupTeam[])[i] as GroupTeam;
		(groups[g] as GroupTeam[])[i] = (groups[h] as GroupTeam[])[j] as GroupTeam;
		(groups[h] as GroupTeam[])[j] = x;
		swap = bestSwap(groups, seedOf);
	}
}

/** Every group plays its own round robin; day i of each group falls on day i. */
export function groupSchedule(
	groups: readonly (readonly string[])[],
	rounds: 1 | 2,
): Matchday[] {
	const schedules = groups
		.filter((group) => group.length >= 2)
		.map((group) => roundRobin(group, rounds));
	const days = schedules.map((schedule) => schedule.length).reduce(max, 0);
	return Array.from({ length: days }, (_, day) => ({
		fixtures: schedules.flatMap((s) => s[day]?.fixtures ?? []),
		byes: schedules.flatMap((s) => s[day]?.byes ?? []),
	}));
}

/**
 * Crossed groups (LCK Cup): each team plays only the teams of the other
 * groups. It takes the days of a full round robin and drops the same-group
 * fixtures, so nobody plays twice a day. `byes` stays empty: with crossed
 * groups a team without a fixture is not resting, it is waiting for the calendar.
 */
export function crossGroupSchedule(
	groups: readonly (readonly string[])[],
	rounds: 1 | 2,
): Matchday[] {
	const groupOf = new Map<string, number>();
	for (const [index, group] of groups.entries()) {
		for (const id of group) groupOf.set(id, index);
	}
	const keep = ({ a, b }: Fixture) => groupOf.get(a) !== groupOf.get(b);
	return roundRobin(groups.flat(), rounds)
		.map((day) => ({ fixtures: day.fixtures.filter(keep), byes: [] }))
		.filter((day) => day.fixtures.length > 0);
}

/** One complete matching per round for two equal groups. */
export function balancedCrossSchedule(
	left: readonly string[],
	right: readonly string[],
): Matchday[] {
	return left.map((_, round) => ({
		fixtures: left.map((a, i) => ({
			a,
			b: right[(i + round) % right.length] as string,
		})),
		byes: [],
	}));
}
