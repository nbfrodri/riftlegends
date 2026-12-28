import {
	MAX_CONTRACT_YEARS,
	type MarketOpening,
	type MarketOutlook,
	type marketQueries,
	type StaffPost,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { prefersLong } from "../market/decision";
import { max } from "../math/int";
import { postToTake, reachable } from "../staff/positions";
import type { CareerState } from "./career";
import type { Rejected } from "./market-answers";
import { clubMarket } from "./market-appraisal";
import { FIRST_YEARS, fewestYears, lastTerms } from "./market-opening";
import { because, clubOutlook, NONE } from "./market-outlook";
import { type MarketState, playsIn } from "./market-people";
import { openMarket } from "./market-quote";
import { teamPositions } from "./staff";
import { draftStaffOffer } from "./staff-market";
import {
	ownPost,
	type StaffPerson,
	staffContractOf,
	staffIn,
} from "./staff-people";
import { draftSacking } from "./staff-release";
import {
	seenSituation,
	staffClub,
	staffReasonsNow,
	usualWage,
} from "./staff-seen";

// `market.outlook` and `market.opening` for the staff (plan 29, hiring, U2 to
// U4; #1944): what they mind of the user's club, what can be done with them and
// what the form opens on, by the rules of `staff.offer` and `staff.release`.

type Asked = Extract<
	z.infer<(typeof marketQueries)["market.outlook"]>,
	{ readonly staff: string }
>;

const isOwn = ({ career }: MarketState, { team }: StaffPerson) =>
	team === career.team;

/** The post they would take: the one held in a renewal, or like theirs. */
function postFor(
	state: MarketState,
	member: StaffPerson,
	asked: StaffPost | undefined,
): StaffPost {
	const own = ownPost(state.career, member);
	if (isOwn(state, member)) return own;
	const { team } = state.career;
	return (
		asked ??
		postToTake(teamPositions(state.career, team), own, undefined) ??
		own
	);
}

/** The offer of the user's club: a renewal names no post (F5). */
const draftFor = (
	state: MarketState,
	member: StaffPerson,
	{ post, ...terms }: { post: StaffPost; salary: number; years: number },
) =>
	draftStaffOffer(state, {
		...terms,
		staff: member.id,
		from: state.career.team,
		...(!isOwn(state, member) && { post }),
	});

/** What the rules say of each thing the user could do with them. */
function actionsOf(
	state: MarketState,
	member: StaffPerson,
	post: StaffPost,
	/** Why nothing at all can be done now, such as a day half played. */
	halted: Rejected | null,
): MarketOutlook["actions"] {
	// With the terms easiest to accept by the rules.
	const terms = { post, salary: 0, years: MAX_CONTRACT_YEARS };
	const draft = draftFor(state, member, terms);
	const offering = because(halted ?? (draft.ok ? draft.refusal : draft));
	if (member.team === null) return { ...NONE, offer: offering };
	if (!isOwn(state, member)) return { ...NONE, clause: offering };
	const { owed, refusal } = draftSacking(state, {
		team: state.career.team,
		staff: member.id,
	});
	return {
		...NONE,
		renew: offering,
		release: { ...because(halted ?? refusal), cost: owed?.salary ?? 0 },
	};
}

export function staffOutlook(
	career: CareerState,
	{ staff, post: asked }: Asked,
): MarketOutlook | null {
	const state = clubMarket(career);
	const member = state && staffIn(state, staff);
	if (!state || !member || !playsIn(state, member)) return null;
	const post = postFor(state, member, asked);
	const { current, age } = seenSituation(state, member);
	const seasons = current?.yearsAtClub ?? 0;
	const open = openMarket(career);
	return {
		reasons: staffReasonsNow(state, member, post),
		here: clubOutlook(
			staffClub(state, member, post),
			isOwn(state, member) ? seasons : 0,
		),
		now: current && clubOutlook(current, seasons),
		prefers: prefersLong(age) ? "long" : "short",
		importSlot: null,
		actions: actionsOf(state, member, post, open.ok ? null : open),
	};
}

/** The post of the last offer, if the club can still give it. */
function lastPost(
	{ career }: MarketState,
	last: ReturnType<typeof lastTerms>,
): StaffPost | undefined {
	if (!last || !("staff" in last.previous)) return undefined;
	const { post } = last.previous;
	return reachable(teamPositions(career, career.team), post) ? post : undefined;
}

export function staffOpening(
	career: CareerState,
	{ staff, post: asked }: Asked,
): MarketOpening | null {
	const state = openMarket(career);
	const member = state.ok && staffIn(state, staff);
	if (!state.ok || !member || !playsIn(state, member)) return null;
	const contract = staffContractOf(state, staff);
	const minYears = fewestYears(state, member, contract);
	if (minYears === undefined) return null;
	const last = lastTerms(state, member);
	const post = postFor(state, member, asked ?? lastPost(state, last));
	const { min, max: most } = usualWage(state, member, post);
	const start = last?.terms ?? {
		// Nobody free has a wage to start from, nor does a league set the least.
		salary: (member.team !== null && contract?.salary) || min,
		years: FIRST_YEARS,
	};
	const terms = { salary: start.salary, years: max(minYears, start.years) };
	const draft = draftFor(state, member, { ...terms, post });
	if (!draft.ok) return null;
	const { kind, round, fee } = draft.offer;
	return {
		kind,
		round,
		post,
		terms: { ...terms, fee },
		minYears,
		usualSalary: { min, max: most },
	};
}
