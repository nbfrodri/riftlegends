import type { StaffId } from "@rift-legends/contracts";
import { reject } from "../server/reject";
import type { MarketStep } from "./market-deals";
import { isUsers, type MarketState } from "./market-people";
import { endContract, owedOn, releaseRefusal } from "./market-release";
import type { MarketOutcome } from "./negotiation";
import { closeSearches } from "./search/state";
import { coverHeadCoach, keepPosts, teamPositions } from "./staff";
import {
	playsUnderContract,
	squadOf,
	staffContractOf,
	staffIn,
} from "./staff-people";

// What a club loses when someone of its staff leaves, and how it sacks them
// (plan 29, hiring, E1 and E2; #1941). The same for the user's and the AI's.

/** One person has one job: hired or sacked as staff, they leave the squad. */
export const leftSquad = (
	{ day }: MarketState,
	id: StaffId,
	team: string | null,
) =>
	team === null ? [] : [{ type: "contract.released", day, player: id, team }];

/** The user's club keeps its posts as they are when someone leaves it (E2). */
export const beforeLeaving = (
	state: MarketState,
	team: string | null,
): MarketState =>
	team !== null && isUsers(state.career, team)
		? { ...state, career: keepPosts(state.career, team) }
		: state;

/** An AI club that lost its head coach has another at once (P8). */
export function afterLeaving(
	{ career: old, day }: MarketState,
	{ career, facts }: MarketStep,
	team: string | null,
): MarketStep {
	if (team === null) return { career, facts };
	if (isUsers(career, team)) {
		const members = career.season.season?.content.match.staff;
		return closeSearches(
			{ career, facts },
			"leftClub",
			(id) => !members?.some((m) => m.id === id && m.team === team),
		);
	}
	const covered = coverHeadCoach(career, team, {
		day,
		before: teamPositions(old, team),
	});
	return { career: covered.career, facts: [...facts, ...covered.facts] };
}

type Sacking = { readonly team: string; readonly staff: StaffId };

/**
 * What sacking someone costs, and why it cannot be done, if so. The command
 * and the view of their contract follow the same rules (#1944).
 */
export function draftSacking(state: MarketState, { team, staff }: Sacking) {
	const owed = owedOn(state, staffContractOf(state, staff));
	const refused = () => {
		if (staffIn(state, staff)?.team !== team) return reject("wrong-action");
		if (playsUnderContract(state, staff))
			return reject("invalid-command", { path: "staff" });
		return releaseRefusal(state, team, owed);
	};
	return { owed, refusal: refused() };
}

/** Sacks someone for this season's wage, or for free without a contract (E1). */
export function sackFrom(
	start: MarketState,
	{ team, staff }: Sacking,
): MarketOutcome {
	const { owed, refusal } = draftSacking(start, { team, staff });
	if (refusal) return refusal;
	const state = beforeLeaving(start, team);
	const also =
		squadOf(state, staff) === team ? leftSquad(state, staff, team) : [];
	const left = endContract(state, { team, person: { staff }, owed, also });
	return { ok: true, ...afterLeaving(state, left, team) };
}
