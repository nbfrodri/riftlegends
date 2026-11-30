import type { DrawView } from "@rift-legends/contracts";

// The state of a draw ceremony after a number of balls (plan 33). The steps
// come from `competition.draw`; this only reads them in order.

export type CeremonyRule = DrawView["relaxed"][number];
type Step = DrawView["steps"][number];

/** Every destination's slots once the first `placed` steps are applied. */
export function slotsAt(
	draw: DrawView,
	placed: number,
): Map<string, (string | null)[]> {
	const slots = new Map(
		draw.destinations.map(({ id, size }) => [
			id,
			Array<string | null>(size).fill(null),
		]),
	);
	for (const { team, destination, slot } of draw.steps.slice(0, placed)) {
		const row = slots.get(destination);
		if (row) row[slot] = team;
	}
	return slots;
}

/** Teams already out of their pot or tier. */
export const drawnAt = (draw: DrawView, placed: number) =>
	new Set(draw.steps.slice(0, placed).map(({ team }) => team));

/** The rules each destination had to relax, from the steps that broke them. */
export function relaxedByDestination(draw: DrawView) {
	const rules = new Map<string, CeremonyRule[]>();
	for (const { destination, relaxed = [] } of draw.steps)
		if (relaxed.length)
			rules.set(destination, [...(rules.get(destination) ?? []), ...relaxed]);
	return rules;
}

/** The step just applied, when there is one. */
export const lastStep = (draw: DrawView, placed: number): Step | undefined =>
	placed > 0 ? draw.steps[placed - 1] : undefined;
