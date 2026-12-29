import type { StaffPost } from "@rift-legends/contracts";
import {
	fairStaffSalary,
	type StaffSituation,
	staffComponents,
} from "../market/staff-decision";
import { idiv } from "../math/int";
import { appraiserOf } from "./market-appraisal";
import type { StaffNegotiation } from "./market-deals";
import { type MarketState, prospects } from "./market-people";
import {
	type Guessed,
	onTermsNow,
	type SeenReason,
	seenReasons,
} from "./market-seen";
import {
	type StaffPerson,
	staffContractOf,
	staffSituation,
} from "./staff-people";

// How someone of the staff sees the user's club before they answer (plan 29,
// hiring, U2; #1944), as `market-seen.ts` does for the players: the factors of
// their answer with what the user can see and nothing else.

/** What a member of the staff is offered: a post in the user's club. */
export const staffClub = (
	state: MarketState,
	member: StaffPerson,
	{ role }: StaffPost,
) => ({ ...prospects(state, member, state.career.team), post: role });

export const seenSituation = (state: MarketState, member: StaffPerson) =>
	staffSituation(state, member, { from: state.career.team, window: 0 });

/** What they earn in `post`, by the ranges of their value on screen. */
export function usualWage(
	state: MarketState,
	member: StaffPerson,
	{ role }: StaffPost,
	situation: StaffSituation = seenSituation(state, member),
) {
	const appraise = appraiserOf(state);
	const wageBy = (pick: (range: { min: number; max: number }) => number) =>
		fairStaffSalary(situation, role, (value) =>
			pick(appraise(member.id, value)),
		);
	return {
		min: wageBy(({ min }) => min),
		middle: wageBy(({ min, max }) => idiv(min + max, 2)),
		max: wageBy(({ max }) => max),
	};
}

/** What of their reasons is only estimated, or not on screen. */
function guessedOf(state: MarketState, member: StaffPerson): Guessed {
	const contract = staffContractOf(state, member.id);
	return {
		money: true,
		stability:
			!!contract?.estimated.includes("untilSeason") || !member.birthDate,
	};
}

/** How they see `post` in the user's club on the terms they have now. */
export function staffReasonsNow(
	state: MarketState,
	member: StaffPerson,
	post: StaffPost,
): SeenReason[] {
	const situation = seenSituation(state, member);
	const club = staffClub(state, member, post);
	const usual = usualWage(state, member, post, situation).middle;
	return seenReasons(
		onTermsNow({ ...situation, fairSalary: usual }, (terms) =>
			staffComponents(situation, { ...club, ...terms }, usual),
		),
		{ ...guessedOf(state, member), money: situation.current !== null },
	);
}

/** How they would see an offer of the user's club. */
export function staffReasonsFor(
	state: MarketState,
	member: StaffPerson,
	{ post, salary, years }: Pick<StaffNegotiation, "post" | "salary" | "years">,
): SeenReason[] {
	const situation = seenSituation(state, member);
	const club = staffClub(state, member, post);
	return seenReasons(
		staffComponents(
			situation,
			{ ...club, salary, years },
			usualWage(state, member, post, situation).middle,
		),
		guessedOf(state, member),
	);
}
