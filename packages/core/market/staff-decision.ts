import {
	DEFAULT_PLAYER_PERSONALITY,
	type LeagueRules,
	MARKET_VALUE,
	type Money,
	PLAYER_PERSONALITIES,
	type StaffMember,
	type StaffRole,
} from "@rift-legends/contracts";
import { max } from "../math/int";
import {
	answerOffer,
	capRoom,
	componentsOf,
	type Employment,
	factors,
	legalTerms,
	type Prospects,
	type Situation,
	type Terms,
	type Weighed,
} from "./decision";
import { wageOf } from "./factors";
import { type StaffValueInput, staffMarketValue } from "./staff-value";

// Plan 29, hiring (#1939): the staff answers an offer as the players do, with
// the same function and hidden bar. What changes is the offered post, which
// takes the place of the minutes and counts in the fair wage.

/**
 * `league` is the one of their club or, for a free person, of the club that
 * makes the offer. `window` is the open one; outside the windows, the caller
 * gives the last that opened (R3).
 */
export interface StaffSituation
	extends Situation,
		Pick<StaffValueInput, "league" | "titles"> {
	readonly member: Pick<StaffMember, "id" | "attributes" | "knownRole">;
	readonly current:
		| (Prospects &
				Employment & {
					/** The post held, or null without one. */
					readonly post: StaffRole | null;
					/**
					 * Every post held since the contract was signed. A promotion
					 * leaves the known role as it is, so without them a demotion
					 * just before renewing would hide it.
					 */
					readonly postsHeld: readonly StaffRole[];
				})
		| null;
}

/** What a club is for someone of the staff: its post is part of it. */
export interface StaffClub extends Prospects {
	readonly post: StaffRole;
}

export interface StaffOffer extends StaffClub, Terms {
	/** The published minimum wages are for players only (plan 30). */
	readonly rules: Pick<LeagueRules, "salaryCap">;
	/** Excludes this person, also on renewal, and the club's academy. */
	readonly payroll: Money;
}

/**
 * Provisional: what a better post adds and a worse one takes. It is small on
 * purpose, because the fair wage already rises with the post: a promotion
 * attracts, but it is not worth doing for the same money (R2).
 */
const POST_POINTS = 4;

/** Posts compare by what they are worth in the market (plan 30 §8.2). */
function postPoints(offered: StaffRole, own: StaffRole) {
	const { staffPosition } = MARKET_VALUE;
	const gap = staffPosition[offered] - staffPosition[own];
	return gap === 0 ? 0 : gap > 0 ? POST_POINTS : -POST_POINTS;
}

/**
 * The highest wage their value earns in the offered post or in any of their
 * own: held under this contract or known for. Whoever is worth a better post
 * is not cheaper in a lower one, to be promoted later for free. `seen` is what
 * is known of each value, for whoever must not know it exactly.
 */
export function fairStaffSalary(
	{ member, league, titles, current }: StaffSituation,
	offered: StaffRole,
	seen: (value: number) => number = (value) => value,
) {
	const posts = [offered, member.knownRole.role, ...(current?.postsHeld ?? [])];
	if (current?.post) posts.push(current.post);
	return posts
		.map((position) => {
			const { value } = staffMarketValue({ member, position, league, titles });
			return wageOf(seen(value), league);
		})
		.reduce(max);
}

/** What `offer` has for and against for them, whatever the league allows. */
function weighedBy(
	situation: StaffSituation,
	offer: StaffClub & Terms,
	fairSalary: Money,
): Weighed {
	const { member, current } = situation;
	return {
		salary: offer.salary,
		fairSalary,
		current,
		scores: factors(situation, offer, current, {
			minutes: postPoints(offer.post, current?.post ?? member.knownRole.role),
			home: 0,
			loyalty: 0,
		}),
		// The staff has no personality when negotiating, for now.
		weights: PLAYER_PERSONALITIES[DEFAULT_PLAYER_PERSONALITY].weights,
	};
}

/** The components of an answer for whom `fairSalary` is the usual wage (#1944). */
export const staffComponents = (
	situation: StaffSituation,
	offer: StaffClub & Terms,
	fairSalary: Money,
) => componentsOf(weighedBy(situation, offer, fairSalary));

/** R1–R3. Only offers within the league's rules reach the person. */
export function decideStaffOffer(situation: StaffSituation, offer: StaffOffer) {
	const ceiling = capRoom(offer.rules.salaryCap, offer.payroll);
	if (!legalTerms(offer, 0, ceiling)) return { answer: "league-rule" } as const;

	return answerOffer({
		...weighedBy(situation, offer, fairStaffSalary(situation, offer.post)),
		situation,
		person: situation.member.id,
		team: offer.team,
		ceiling,
	});
}
