import type { StaffId } from "@rift-legends/contracts";
import { releaseContract } from "../finance/limits";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import { refusedBy } from "./market-answers";
import { clubFinances } from "./market-budget";
import {
	expireOffers,
	type MarketStep,
	personOf,
	withMarketFacts,
} from "./market-deals";
import type { MarketState } from "./market-people";
import { isUsers, type MarketOutcome } from "./negotiation";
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
	if (team === null || isUsers(career, team)) return { career, facts };
	const covered = coverHeadCoach(career, team, {
		day,
		before: teamPositions(old, team),
	});
	return { career: covered.career, facts: [...facts, ...covered.facts] };
}

/** Sacks someone for this season's wage, or for free without a contract (E1). */
export function sackFrom(
	start: MarketState,
	{ team, staff }: { readonly team: string; readonly staff: StaffId },
): MarketOutcome {
	if (staffIn(start, staff)?.team !== team) return reject("wrong-action");
	if (playsUnderContract(start, staff))
		return reject("invalid-command", { path: "staff" });
	const contract = staffContractOf(start, staff);
	const owed =
		contract && contract.untilSeason >= start.season.year ? contract : null;
	const refusal =
		owed &&
		refusedBy(clubFinances(start, team), (club) => releaseContract(club, owed));
	if (refusal) return refusal;
	const state = beforeLeaving(start, team);
	const facts: Emitted[] = [
		{ type: "contract.released", day: state.day, staff, team },
		...(owed
			? [
					{
						type: "finance.moved",
						team,
						kind: "release",
						amount: owed.salary,
						staff,
					},
				]
			: []),
		...(squadOf(state, staff) === team ? leftSquad(state, staff, team) : []),
	];
	// What other clubs offered was for someone under contract.
	const others = expireOffers(
		withMarketFacts(state, facts),
		(offer) => personOf(offer) === staff && offer.from !== team,
	);
	return {
		ok: true,
		...afterLeaving(
			state,
			{ career: others.career, facts: [...facts, ...others.facts] },
			team,
		),
	};
}
