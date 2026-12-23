import type {
	StaffAttribute,
	StaffId,
	StaffMember,
	StaffPositions,
} from "@rift-legends/contracts";

/** The analyst a system reads, and their rating in its attribute. */
export interface BestAnalyst {
	readonly person: StaffId;
	readonly rating: number;
}

/**
 * The best of a team's analysts in `attribute` (plan 29, S5): whoever holds
 * the post, not the known role. A tie goes to the first slot.
 */
export function bestAnalyst(
	positions: StaffPositions,
	members: readonly StaffMember[],
	attribute: StaffAttribute,
): BestAnalyst | undefined {
	let best: BestAnalyst | undefined;
	for (const person of positions.analysts) {
		const rating = members.find(({ id }) => id === person)?.attributes[
			attribute
		];
		if (rating !== undefined && (!best || rating > best.rating))
			best = { person, rating };
	}
	return best;
}
