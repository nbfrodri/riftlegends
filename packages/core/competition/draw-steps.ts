import type { BracketDraw } from "@rift-legends/contracts";
import { brokenRules } from "./bracket-draw";
import { clashing } from "./separate-leagues";

// The draw as a ceremony (plan 33, D1): the order in which each team leaves
// its pot or tier, rebuilt from the saved result with a fixed rule. No rolls,
// so the last step always gives the saved result.

type DrawRule = BracketDraw["avoid"][number];
export type CeremonyRule = DrawRule | "league";

/** A group or a first-round series, with its teams in the saved result. */
interface Filled {
	readonly id: string;
	readonly teams: readonly string[];
}

export interface Placement {
	readonly team: string;
	/** 1-based pot or tier. */
	readonly origin: number;
	readonly destination: string;
	/** 0-based place inside the destination. */
	readonly slot: number;
}

export interface DrawStep extends Placement {
	/** Rules this step breaks for the first time (D2). */
	readonly relaxed?: CeremonyRule[];
}

type Layout = readonly (readonly (string | undefined)[])[];
type Breaks<R> = (rule: R, layout: Layout) => boolean;

/** Pot by pot and, in each pot, group by group: each team takes the next free slot. */
export function potSteps(
	pots: readonly (readonly string[])[],
	groups: readonly Filled[],
): Placement[] {
	const filled = new Map<string, number>();
	const steps: Placement[] = [];
	pots.forEach((pot, index) => {
		for (const { id, teams } of groups)
			for (const team of pot.filter((entry) => teams.includes(entry))) {
				const slot = filled.get(id) ?? 0;
				filled.set(id, slot + 1);
				steps.push({ team, origin: index + 1, destination: id, slot });
			}
	});
	return steps;
}

/** The slot of the team of tier `a` in a series that crosses tiers `a` and `b`. */
function crossing(
	{ teams }: Filled,
	tierOf: ReadonlyMap<string, number>,
	[a, b]: readonly [number, number],
) {
	const [x, y] = teams.map((team) => tierOf.get(team));
	if (x === a && y === b) return 0;
	return x === b && y === a ? 1 : undefined;
}

/**
 * For each pair of `meet` in order, the series that cross those tiers in
 * bracket order, the team of the first tier first. Then the other series,
 * the better seed first.
 */
export function pairSteps(
	tierOf: ReadonlyMap<string, number>,
	meet: readonly (readonly [number, number])[],
	series: readonly Filled[],
): Placement[] {
	const steps: Placement[] = [];
	const done = new Set<string>();
	const take = ({ id, teams }: Filled, first: number) => {
		done.add(id);
		for (const slot of [first, 1 - first]) {
			const team = teams[slot] as string;
			steps.push({
				team,
				origin: tierOf.get(team) ?? 0,
				destination: id,
				slot,
			});
		}
	};
	for (const tiers of meet)
		for (const entry of series) {
			if (done.has(entry.id)) continue;
			const first = crossing(entry, tierOf, tiers);
			if (first !== undefined) take(entry, first);
		}
	for (const entry of series) if (!done.has(entry.id)) take(entry, 0);
	return steps;
}

/** Each rule of `relaxed` goes on the first step after which `breaks` holds. */
export function markRelaxed<R extends CeremonyRule>(
	steps: readonly Placement[],
	destinations: readonly { readonly id: string; readonly size: number }[],
	relaxed: readonly R[],
	breaks: Breaks<R>,
): DrawStep[] {
	const layout = destinations.map(({ size }) =>
		Array<string | undefined>(size).fill(undefined),
	);
	const index = new Map(destinations.map(({ id }, i) => [id, i]));
	let open = [...relaxed];
	return steps.map((step) => {
		const row = layout[index.get(step.destination) ?? -1];
		if (row) row[step.slot] = step.team;
		const now = open.filter((rule) => breaks(rule, layout));
		open = open.filter((rule) => !now.includes(rule));
		return now.length ? { ...step, relaxed: now } : step;
	});
}

/** The bracket rules on a half-drawn first round, series in bracket order. */
export const bracketBreaks =
	(
		regionOf: ReadonlyMap<string, string>,
		met: (a: string, b: string) => boolean,
	): Breaks<DrawRule> =>
	(rule, layout) =>
		brokenRules(
			[rule],
			layout
				.flat()
				.map((team) =>
					team === undefined
						? undefined
						: { team, region: regionOf.get(team) ?? "" },
				),
			met,
		).length > 0;

/** Two teams of a league or region in one group, as the group draw counts it. */
export const groupBreaks =
	(
		teams: ReadonlyMap<
			string,
			{ team: string; league: string; region: string }
		>,
	): Breaks<CeremonyRule> =>
	(_rule, layout) =>
		layout.some((group) =>
			clashing(group.flatMap((team) => teams.get(team ?? "") ?? [])),
		);
