import type {
	ClubDecision,
	PlayerContract,
	StaffId,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { releaseContract } from "../finance/limits";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career } from "./career";
import { type Rejected, refusedBy } from "./market-answers";
import { clubFinances } from "./market-budget";
import { canTrade } from "./market-calendar";
import { isClausePaid, isCovered } from "./market-cover";
import {
	expireOffers,
	type MarketStep,
	personOf,
	withMarketFacts,
} from "./market-deals";
import { departureRefusal } from "./market-imports";
import {
	contractOf,
	everyone,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { type MarketOutcome, worksUnderContract } from "./negotiation";

// How a club ends a contract before its time (plan 17, market screen, K4;
// #1883), of a player here and of the staff in `staff-release.ts`. It is the
// same for the user's club and the AI's.

type Contract = Career["contracts"][number];

/** What ending `contract` costs: nothing once it is over. */
export const owedOn = <C extends Contract>(
	{ season }: MarketState,
	contract: C | undefined,
) => (contract && contract.untilSeason >= season.year ? contract : null);

/** Why `team` cannot pay what it owes, if so (D5). */
export const releaseRefusal = (
	state: MarketState,
	team: string,
	owed: Contract | null,
): Rejected | null =>
	owed &&
	refusedBy(clubFinances(state, team), (club) => releaseContract(club, owed));

/**
 * The career once `team` lets someone go, paying what is `owed`. What other
 * clubs offered was for someone under contract, so it ends; the club's own
 * negotiation stays, with its rounds spent and nothing to answer.
 */
export function endContract(
	state: MarketState,
	{
		team,
		person,
		owed,
		decision,
		also = [],
	}: {
		readonly team: string;
		readonly person:
			| { readonly player: PlayerContract["player"] }
			| { readonly staff: StaffId };
		readonly owed: Contract | null;
		readonly decision?: ClubDecision | undefined;
		/** Other facts of the same block. */
		readonly also?: readonly Emitted[];
	},
): MarketStep {
	const id: string = "player" in person ? person.player : person.staff;
	const facts: Emitted[] = [
		{
			type: "contract.released",
			day: state.day,
			...person,
			team,
			...(decision && { decision }),
		},
		...(owed
			? [
					{
						type: "finance.moved",
						team,
						kind: "release",
						amount: owed.salary,
						...person,
					},
				]
			: []),
		...also,
	];
	const others = expireOffers(
		withMarketFacts(state, facts),
		(offer) => personOf(offer) === id && offer.from !== team,
	);
	const { market } = others.career;
	return {
		career: {
			...others.career,
			market: {
				...market,
				negotiations: market.negotiations.map((offer) => {
					if (personOf(offer) !== id) return offer;
					const { asks: _, ...answered } = offer;
					return answered;
				}),
			},
		},
		facts: [...facts, ...others.facts],
	};
}

/**
 * Whether `team` could still play without `player` (K4), within its league's
 * import slots (D6). Whoever leaves by a
 * clause already paid does not count: nobody can stop it.
 */
function rosterRefusal(
	state: MarketState,
	team: string,
	player: MarketPlayer,
): Rejected | null {
	const others = everyone(state.season).filter(
		(other) =>
			other.team === team &&
			other.id !== player.id &&
			!isClausePaid(state.career, other.id),
	);
	const { minRosterSize } = leagueFinances(leagueOf(state, team));
	const missing = minRosterSize - others.length;
	if (missing > 0) return reject("roster-minimum", { by: missing, team });
	return isCovered(state, player)
		? departureRefusal(state, player)
		: reject("roster-minimum", { role: player.role, team });
}

type Release = {
	readonly team: string;
	readonly player: PlayerContract["player"];
};

/**
 * What releasing a player of `team` costs, and why it cannot, if so. The
 * command and the view of his contract follow the same rules (#1885).
 */
export function draftRelease(
	state: MarketState,
	{ team, player: id }: Release,
): {
	readonly owed: PlayerContract | null;
	readonly refusal: Rejected | null;
} {
	const player = playerIn(state, id);
	const owed = owedOn(state, contractOf(state, id));
	const refused = (): Rejected | null => {
		// Nor can a club dodge a clause already paid (N2).
		if (player?.team !== team || isClausePaid(state.career, id))
			return reject("wrong-action");
		if (worksUnderContract(state, id))
			return reject("invalid-command", { path: "player" });
		if (!canTrade(state.season, "release", [team], state.day))
			return reject("window-closed");
		return (
			rosterRefusal(state, team, player) ?? releaseRefusal(state, team, owed)
		);
	};
	return { owed, refusal: refused() };
}

/** Releases a player of `team` for this season's wage, inside a window. */
export function releaseFrom(
	state: MarketState,
	{
		team,
		player,
		decision,
	}: Release & {
		/** Why an AI club does it, which the fact tells. */
		readonly decision?: ClubDecision;
	},
): MarketOutcome {
	const { owed, refusal } = draftRelease(state, { team, player });
	if (refusal) return refusal;
	return {
		ok: true,
		...endContract(state, { team, person: { player }, owed, decision }),
	};
}
