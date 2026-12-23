import type {
	StaffPositions,
	StaffPost,
	StaffRole,
} from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";

// What the staff's answers read of their past (plan 29, hiring; #1941): the
// season each one joined their club and the posts they have held under their
// contract. The state does not keep it: it is the fold of the staff's facts,
// the same while playing and when the career is read back.

/** A fact of the staff and the season it happened in. */
export interface StaffFact {
	readonly year: number;
	readonly fact: Emitted;
}

interface Tenure {
	/** Absent for whoever was at the club when the career started. */
	readonly since?: number;
	readonly posts: readonly StaffRole[];
}
export type Tenures = ReadonlyMap<string, Tenure>;

/** Everyone with a post, and its role. */
const holdersOf = ({
	analysts,
	positionalCoaches,
	...single
}: StaffPositions): (readonly [string, StaffRole])[] => [
	...(["headCoach", "assistantCoach", "psychologist"] as const).flatMap(
		(role) => {
			const person = single[role];
			return person === undefined ? [] : [[person, role] as const];
		},
	),
	...analysts.map((person) => [person, "analyst"] as const),
	...ROLES.flatMap((position) => {
		const person = positionalCoaches[position];
		return person === undefined ? [] : [[person, "positionalCoach"] as const];
	}),
];

/** Who the fact says holds, or held, a post, and its role. */
function heldIn(fact: Emitted): readonly (readonly [string, StaffRole])[] {
	if (fact.type === "staff.promoted") {
		const { person, from } = fact as unknown as {
			person: string;
			from: StaffPost;
		};
		return [
			[person, from.role],
			[person, "headCoach"],
		];
	}
	if (fact.type !== "staff.assigned") return [];
	const { before, after } = fact as unknown as {
		before: StaffPositions;
		after: StaffPositions;
	};
	return [...holdersOf(before), ...holdersOf(after)];
}

function apply(tenures: Map<string, Tenure>, { year, fact }: StaffFact) {
	const { type, person, staff } = fact;
	if (type === "staff.signed")
		tenures.set(String(person), { since: year, posts: [] });
	if (type === "contract.renewed" && typeof staff === "string")
		tenures.set(staff, { ...tenures.get(staff), posts: [] });
	if (
		(type === "contract.released" || type === "contract.expired") &&
		typeof staff === "string"
	)
		tenures.delete(staff);
	for (const [holder, role] of heldIn(fact)) {
		const own = tenures.get(holder) ?? { posts: [] };
		if (!own.posts.includes(role))
			tenures.set(holder, { ...own, posts: [...own.posts, role] });
	}
}

export function tenuresOf(
	facts: readonly StaffFact[],
	start: Tenures = new Map(),
): Tenures {
	const tenures = new Map(start);
	for (const fact of facts) apply(tenures, fact);
	return tenures;
}

/** The career once these facts of its staff happened: itself if none counts. */
export function foldTenures(
	career: Career,
	facts: readonly StaffFact[],
): Career {
	const tenures = tenuresOf(facts, career.tenures);
	const same =
		tenures.size === career.tenures.size &&
		[...tenures].every(([id, own]) => career.tenures.get(id) === own);
	return same ? career : { ...career, tenures };
}
