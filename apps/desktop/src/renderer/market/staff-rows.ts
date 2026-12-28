import type { MarketStaff, StaffRole } from "@rift-legends/contracts";
import type { Slot } from "../database/staff-person";
import type { Member } from "../database/staff-table";
import { type ListedTerms, valueCentre } from "../market-rows";

// The staff of a career's Market as candidates for a post (plan 29, U1).

/** `level` is the one in the post chosen, not in the role they are known for. */
export type StaffRow = Member & { readonly market?: ListedTerms };

const costOf = ({ market }: StaffRow) =>
	market ? valueCentre(market.value) : Number.POSITIVE_INFINITY;

/** The best in `post` first and, among equals, the cheapest. */
export function candidates(
	members: readonly Member[],
	terms: readonly MarketStaff[number][],
	post: StaffRole,
): readonly StaffRow[] {
	const byId = new Map<string, ListedTerms>(
		terms.map((row) => [row.staff, row]),
	);
	return members
		.map((member): StaffRow => {
			const market = byId.get(member.id);
			return {
				...member,
				level: member.levels[post],
				...(market && { market }),
			};
		})
		.sort((a, b) => b.level - a.level || costOf(a) - costOf(b));
}

export type Holder = {
	readonly slot: Slot;
	readonly person: Member | undefined;
};

/**
 * Who a newcomer would leave without `post`: the weakest of those who have it,
 * or nobody while there is an empty place. Their `level` is the one in it.
 */
export function wouldLeave(
	holders: readonly Holder[],
	post: StaffRole,
): Member | undefined {
	const own = holders.filter(({ slot }) => slot.role === post);
	if (own.some(({ person }) => !person)) return undefined;
	return own
		.flatMap(({ person }) =>
			person ? [{ ...person, level: person.levels[post] }] : [],
		)
		.sort((a, b) => a.level - b.level)[0];
}
