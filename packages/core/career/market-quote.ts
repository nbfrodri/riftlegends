import type {
	careerQueries,
	MarketQuote,
	StaffId,
} from "@rift-legends/contracts";
import { withSigningBuyout } from "../market/transfer";
import { reject } from "../server/reject";
import { holderIn } from "../staff/positions";
import type { Career, CareerState } from "./career";
import { limitsWith, type Rejected } from "./market-answers";
import { appraiserOf, limitsView } from "./market-appraisal";
import { marketNow } from "./market-commands";
import type { StaffNegotiation } from "./market-deals";
import { leagueOf, type MarketState } from "./market-people";
import { valueIn } from "./market-value";
import { type DraftOffer, draftOffer } from "./negotiation";
import { teamPositions } from "./staff";
import { draftStaffOffer } from "./staff-market";
import { staffValueAt } from "./staff-people";

// The `market.quote` query (plan 17, market screen, Q6 and Q7; #1881): the
// offer the command would send, without sending it. What the person or their
// club would answer is never part of it.

type Payload = ReturnType<
	(typeof careerQueries.kinds)["market.quote"]["parse"]
>;

const nothing = ({ error }: Rejected): MarketQuote => ({
	refusal: error,
	offer: null,
});

/** The market the user can offer in now, as the commands require it. */
export function openMarket(state: CareerState) {
	if (state.career?.ended) return reject("career-ended");
	if (state.career?.sacked) return reject("wrong-action");
	return marketNow(state);
}

/** Whoever has the post offered to someone new, and would lose it. */
const displaced = ({ career }: MarketState, offer: StaffNegotiation) =>
	offer.kind === "renew"
		? undefined
		: holderIn(teamPositions(career, career.team), offer.post);

/** The drafted offer, with what the person is worth where they would sign. */
function draft(state: MarketState, payload: Payload) {
	const { team } = state.career;
	if ("player" in payload) {
		const drafted = draftOffer(state, { ...payload, from: team });
		if (!drafted.ok) return drafted;
		const value = valueIn(state, drafted.player, leagueOf(state, team));
		return { ...drafted, value, replaces: undefined };
	}
	const drafted = draftStaffOffer(state, { ...payload, from: team });
	if (!drafted.ok) return drafted;
	const { member, offer } = drafted;
	return {
		...drafted,
		value: staffValueAt(state, member, offer),
		replaces: displaced(state, offer),
	};
}

export function marketQuote(state: CareerState, payload: Payload): MarketQuote {
	const market = openMarket(state);
	if (!market.ok) return nothing(market);
	const drafted = draft(market, payload);
	return drafted.ok ? quoted(market, drafted) : nothing(drafted);
}

function quoted(
	state: MarketState,
	{
		offer,
		contract,
		refusal,
		value,
		replaces,
	}: DraftOffer<
		Career["market"]["negotiations"][number],
		Career["contracts"][number]
	> & { readonly value: number; readonly replaces: StaffId | undefined },
): MarketQuote {
	const left = limitsWith(state, offer, contract);
	if (!left) return nothing(refusal ?? reject("wrong-action"));
	const { kind, round, fee } = offer;
	const person = "player" in offer ? offer.player : offer.staff;
	const worth = appraiserOf(state)(person, value);
	const clauseAt = (amount: number) =>
		withSigningBuyout(contract, state.season.year, amount).buyout;
	return {
		refusal: refusal?.error ?? null,
		offer: {
			kind,
			round,
			fee,
			buyout: { min: clauseAt(worth.min), max: clauseAt(worth.max) },
			replaces: replaces ?? null,
			limits: limitsView(state, left),
		},
	};
}
