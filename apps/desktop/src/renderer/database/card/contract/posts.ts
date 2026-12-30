import {
	ROLES,
	type StaffId,
	type StaffPositions,
	type StaffPost,
	type StaffRole,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { knownRole, type Member } from "../../staff-table";
import type { ContractFile, StaffSubject } from "./contract-data";

// The posts of the staff in an offer (plan 29, hiring, U3; #1944): the places
// of the user's club, who has each and which one is offered.

const ANALYSTS = [0, 1, 2] as const;

/** Every place of a club, in the order of its Staff screen. */
const PLACES: readonly StaffPost[] = [
	{ role: "headCoach" },
	{ role: "assistantCoach" },
	...ANALYSTS.map((slot) => ({ role: "analyst" as const, slot })),
	...ROLES.map((position) => ({
		role: "positionalCoach" as const,
		position,
	})),
	{ role: "psychologist" },
	{ role: "sportingDirector" },
];

export const keyOf = (post: StaffPost): string => {
	if (post.role === "analyst") return `${post.role}-${post.slot}`;
	return post.role === "positionalCoach"
		? `${post.role}-${post.position}`
		: post.role;
};

function holderId(
	positions: StaffPositions | undefined,
	post: StaffPost,
): StaffId | undefined {
	switch (post.role) {
		case "analyst":
			return positions?.analysts[post.slot];
		case "positionalCoach":
			return positions?.positionalCoaches[post.position];
		default:
			return positions?.[post.role];
	}
}

export const heldBy = (positions: StaffPositions | undefined, id: StaffId) =>
	PLACES.find((post) => holderId(positions, post) === id);

export const holderOf = (
	{ positions, members }: Pick<StaffSubject, "positions" | "members">,
	post: StaffPost,
): Member | undefined => {
	const id = holderId(positions, post);
	return id && members.find((member) => member.id === id);
};

/**
 * The places that can be offered. Those of the analysts are all the same: with
 * one free there is nobody to choose.
 */
export function placesOf(
	positions: StaffPositions | undefined,
): readonly StaffPost[] {
	const free = positions?.analysts.length ?? 0;
	return PLACES.filter(
		(post) =>
			post.role !== "analyst" || free >= ANALYSTS.length || post.slot === free,
	);
}

/** The place of that role: a free one or, without any, the weakest's. */
export function placeFor(
	positions: StaffPositions | undefined,
	like: { readonly role: StaffRole; readonly position?: string },
	members: readonly Member[],
): StaffPost {
	const levelAt = (post: StaffPost) =>
		holderOf({ positions, members }, post)?.levels[post.role] ?? -1;
	const [place] = placesOf(positions)
		.filter(
			(post) =>
				post.role === like.role &&
				(like.position === undefined ||
					("position" in post && post.position === like.position)),
		)
		.sort((a, b) => levelAt(a) - levelAt(b));
	return place ?? { role: "headCoach" };
}

/** «Coach de posición (Mid)»; every analyst's place has the same name. */
export const postName = (post: StaffPost, t: Translate) =>
	knownRole({ knownRole: post }, t);

/** The post what is on screen is about. */
export const postIn = ({ matter }: ContractFile, person: StaffSubject) =>
	(matter?.kind === "offer" && matter.post) || person.post;
