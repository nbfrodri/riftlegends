import {
	ROLES,
	type StaffId,
	type StaffMember,
	type StaffPositions,
	type StaffPost,
} from "@rift-legends/contracts";
import { positionLevel } from "./level";

// Plan 29, §3: who holds each position of a team. The posts are the quotas
// (one head coach, one assistant, three analyst slots, one coach per position
// and one psychologist and director), with one post per person (P4). The AI
// fills them by known role and promotes when its head coach is missing (P8).
// The career command that stores them is #1600.

/** What decides the post of a member of the staff. */
type Candidate = Pick<StaffMember, "id" | "knownRole" | "attributes">;

/** One post of a team; analysts have three slots, in order. */
export type Post = StaffPost;

/** Who goes to a post; `null` empties it, and `swap` sends its holder back. */
export interface Assignment {
	readonly post: Post;
	readonly person: StaffId | null;
	readonly swap: boolean;
}

/** Someone the AI moved to head coach, and the post they left empty. */
export interface Promotion {
	readonly person: StaffId;
	readonly from: Post;
}

/** The positions the AI leaves, with its promotion if it made one. */
export interface Staffing {
	readonly positions: StaffPositions;
	readonly promoted: Promotion | null;
}

/** A team with every post empty; new each time, so nobody shares it. */
export const emptyPositions = (): StaffPositions => ({
	analysts: [],
	positionalCoaches: {},
});

const HEAD_COACH: Post = { role: "headCoach" };

/** Every post, in the order the positions keep and the AI fills them. */
const POSTS: readonly Post[] = [
	HEAD_COACH,
	{ role: "assistantCoach" },
	{ role: "analyst", slot: 0 },
	{ role: "analyst", slot: 1 },
	{ role: "analyst", slot: 2 },
	...ROLES.map((position): Post => ({ role: "positionalCoach", position })),
	{ role: "psychologist" },
	{ role: "sportingDirector" },
];

const keyOf = (post: Post): string => {
	switch (post.role) {
		case "analyst":
			return `analyst:${post.slot}`;
		case "positionalCoach":
			return `positionalCoach:${post.position}`;
		default:
			return post.role;
	}
};

/** Who holds `post` in `positions`, if anyone. */
export function holderIn(
	positions: StaffPositions,
	post: Post,
): StaffId | undefined {
	switch (post.role) {
		case "analyst":
			return positions.analysts[post.slot];
		case "positionalCoach":
			return positions.positionalCoaches[post.position];
		default:
			return positions[post.role];
	}
}

/** The posts somebody holds, in post order. */
export const heldPosts = (positions: StaffPositions) =>
	POSTS.flatMap((post) => {
		const person = holderIn(positions, post);
		return person === undefined ? [] : [{ post, person }];
	});

/** Who holds each post, by its key. */
const holdersOf = (positions: StaffPositions): Map<string, StaffId> =>
	new Map(
		heldPosts(positions).map(({ post, person }) => [keyOf(post), person]),
	);

/** How many posts a team has, and how many have someone in them. */
export const postCount = (positions: StaffPositions) => ({
	filled: holdersOf(positions).size,
	total: POSTS.length,
});

/** The positions of these holders; the analysts close any gap. */
function positionsOf(holders: ReadonlyMap<string, StaffId>): StaffPositions {
	const positions = emptyPositions();
	for (const post of POSTS) {
		const person = holders.get(keyOf(post));
		if (person === undefined) continue;
		switch (post.role) {
			case "analyst":
				positions.analysts.push(person);
				break;
			case "positionalCoach":
				positions.positionalCoaches[post.position] = person;
				break;
			default:
				positions[post.role] = person;
		}
	}
	return positions;
}

/**
 * The posts without whoever is not in `members`; the analysts close the gap.
 * With everybody in, the same positions.
 */
export function withoutDeparted(
	positions: StaffPositions,
	members: ReadonlySet<StaffId>,
): StaffPositions {
	const holders = holdersOf(positions);
	const kept = [...holders].filter(([, person]) => members.has(person));
	return kept.length === holders.size ? positions : positionsOf(new Map(kept));
}

/** Whether two positions have the same holder in every post. */
export function samePositions(a: StaffPositions, b: StaffPositions): boolean {
	const left = holdersOf(a);
	const right = holdersOf(b);
	return (
		left.size === right.size &&
		[...left].every(([post, person]) => right.get(post) === person)
	);
}

/**
 * Whether someone can go to `post` in `positions`: an analyst slot is one
 * held or the next free one, never past it, since the analysts close any gap.
 */
export const reachable = (positions: StaffPositions, post: Post): boolean =>
	post.role !== "analyst" || post.slot <= positions.analysts.length;

/** Who holds `post` in `positions`, if it is an analyst's. */
export const analystIn = (positions: StaffPositions, post: Post) =>
	post.role === "analyst" ? positions.analysts[post.slot] : undefined;

/**
 * The post someone offered `post` takes now. The analysts may have moved since:
 * it is the slot of the one to replace or, without them, the next free one, if
 * any. Nobody else loses theirs.
 */
export function postToTake(
	positions: StaffPositions,
	post: Post,
	replaces: StaffId | undefined,
): Post | undefined {
	if (post.role !== "analyst") return post;
	const taken = replaces && postOf(positions, replaces);
	if (taken?.role === "analyst") return taken;
	return POSTS.find(
		(own) => own.role === "analyst" && holderIn(positions, own) === undefined,
	);
}

/** The post `person` holds, if any. */
export const postOf = (
	positions: StaffPositions,
	person: StaffId,
): Post | undefined =>
	POSTS.find((post) => holderIn(positions, post) === person);

/**
 * Puts `person` in `post`, out of the post they held (P4). The holder it
 * displaces is left without a post or, with `swap`, takes the post `person`
 * left (P2). The post they already hold, or emptying an empty one, returns
 * the same positions.
 */
export function assignPost(
	positions: StaffPositions,
	{ post, person, swap }: Assignment,
): StaffPositions {
	const holders = holdersOf(positions);
	const target = keyOf(post);
	const displaced = holders.get(target);
	if ((person ?? undefined) === displaced) return positions;
	if (person === null) {
		holders.delete(target);
		return positionsOf(holders);
	}
	const left = postOf(positions, person);
	if (left) holders.delete(keyOf(left));
	holders.set(target, person);
	if (swap && left && displaced !== undefined)
		holders.set(keyOf(left), displaced);
	return positionsOf(holders);
}

const fits = (post: Post, { knownRole }: Candidate): boolean =>
	post.role === knownRole.role &&
	(post.role !== "positionalCoach" ||
		(knownRole.role === "positionalCoach" &&
			post.position === knownRole.position));

/**
 * How the AI staffs a team from its members, in their order: each takes the
 * first free post of their known role, and whoever does not fit has none
 * (P5). Without a head coach, it promotes one (P8).
 */
export function aiPositions(members: readonly Candidate[]): Staffing {
	const holders = new Map<string, StaffId>();
	for (const member of members) {
		const free = POSTS.find(
			(post) => fits(post, member) && !holders.has(keyOf(post)),
		);
		if (free) holders.set(keyOf(free), member.id);
	}
	return promoteHeadCoach(positionsOf(holders), members);
}

/**
 * With the head coach post empty, the assistant or analyst with the best
 * head coach level takes it; a tie goes to more Experience, then to the
 * assistant and the analysts in order. Nobody to promote leaves it empty.
 */
export function promoteHeadCoach(
	positions: StaffPositions,
	members: readonly Candidate[],
): Staffing {
	if (positions.headCoach !== undefined) return { positions, promoted: null };
	const byId = new Map(members.map((member) => [member.id, member]));
	let best: { readonly member: Candidate; readonly from: Post } | undefined;
	for (const from of POSTS.filter(isPromotable)) {
		const holder = holderIn(positions, from);
		const member = holder === undefined ? undefined : byId.get(holder);
		if (member && (!best || outranks(member, best.member)))
			best = { member, from };
	}
	if (!best) return { positions, promoted: null };
	const person = best.member.id;
	return {
		positions: assignPost(positions, { post: HEAD_COACH, person, swap: false }),
		promoted: { person, from: best.from },
	};
}

const isPromotable = ({ role }: Post) =>
	role === "assistantCoach" || role === "analyst";

/** Strictly better as head coach: level first, then Experience. */
function outranks(a: Candidate, b: Candidate): boolean {
	const level = (member: Candidate) =>
		positionLevel(member.attributes, "headCoach");
	if (level(a) !== level(b)) return level(a) > level(b);
	return a.attributes.experience > b.attributes.experience;
}
