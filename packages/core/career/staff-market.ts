import type {
	DirectorAtWork,
	StaffContract,
	StaffId,
	StaffPost,
} from "@rift-legends/contracts";
import { bestOffer } from "../market/free-agent";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import { analystIn, postToTake, reachable } from "../staff/positions";
import {
	answered,
	answerWith,
	inRound,
	keepNegotiation,
	limitRefusal,
	type Rejected,
} from "./market-answers";
import { awaitsAnswer } from "./market-budget";
import { canTrade, isWindowOpen } from "./market-calendar";
import { answerAll } from "./market-choice";
import {
	type MarketStep,
	paidFacts,
	personOf,
	type StaffNegotiation,
	settleDeal,
	signedTerms,
} from "./market-deals";
import { leagueOf, type MarketState, prospects } from "./market-people";
import {
	type DraftOffer,
	isShortRenewal,
	type MarketOutcome,
	madeFact,
} from "./negotiation";
import { keepPosts, placeHired, teamPositions } from "./staff";
import {
	ownPost,
	playsUnderContract,
	type StaffPerson,
	squadOf,
	staffContractFor,
	staffContractOf,
	staffIn,
	weigh,
} from "./staff-people";
import { afterLeaving, beforeLeaving, leftSquad } from "./staff-release";
import { nextRound } from "./talks";

// How a club hires and renews its staff (plan 29, hiring, F1 to F7; #1941),
// with the offers, limits and contracts of the players. The rules are the same
// for the user's club and the AI's.

/** What a club offers a member of the staff; the fee is never a choice. */
export interface StaffProposal {
	readonly from: string;
	readonly staff: StaffId;
	/** Only to hire: a renewal is for the post they hold (F5). */
	readonly post?: StaffPost;
	readonly salary: number;
	readonly years: number;
	/** Who makes it for the user, if not them (plan 30, D4). */
	readonly director?: DirectorAtWork;
}

function closeStaffDeal(
	start: MarketState,
	deal: StaffNegotiation,
	contract: StaffContract,
): MarketStep {
	const { kind, from, to, staff, fee } = deal;
	const terms = signedTerms(contract);
	if (kind === "renew")
		return settleDeal(start, deal, contract, [
			{
				type: "contract.renewed",
				day: start.day,
				staff,
				team: from,
				contract: terms,
			},
		]);
	const left = beforeLeaving(start, to);
	const state = { ...left, career: keepPosts(left.career, from) };
	const posts = teamPositions(state.career, from);
	const post = postToTake(posts, deal.post, deal.replaces);
	const signed: Emitted = {
		type: "staff.signed",
		day: start.day,
		person: staff,
		from: to,
		to: from,
		post: post ?? deal.post,
		fee,
		contract: terms,
	};
	const settled = afterLeaving(
		state,
		settleDeal(state, deal, contract, [
			signed,
			...paidFacts(deal, { staff }),
			...leftSquad(state, staff, squadOf(state, staff)),
		]),
		to,
	);
	if (!post) return settled;
	const placed = placeHired(settled.career, from, {
		day: start.day,
		person: staff,
		post,
	});
	return { career: placed.career, facts: [...settled.facts, ...placed.facts] };
}

/** They answer an offer, and a yes closes the deal. */
const askStaff = (
	state: MarketState,
	member: StaffPerson,
	offer: StaffNegotiation,
) =>
	answerWith(
		state.career,
		offer,
		{ by: "staff", decision: inRound(offer, weigh(state, member, offer)) },
		() => closeStaffDeal(state, offer, staffContractFor(state, member, offer)),
	);

/**
 * A free person waits for the next market day to compare offers (F1) while
 * the club's window is open or somebody else's offer waits too.
 */
export function waits(
	state: MarketState,
	{ kind, from, staff, offerId }: StaffNegotiation,
) {
	if (kind !== "sign") return false;
	return (
		isWindowOpen(state.season, leagueOf(state, from), state.day) ||
		state.career.market.negotiations.some(
			(other) =>
				personOf(other) === staff &&
				other.offerId !== offerId &&
				awaitsAnswer(other),
		)
	);
}

function answerTo(
	state: MarketState,
	member: StaffPerson,
	offer: StaffNegotiation,
): MarketStep {
	const decision = weigh(state, member, offer);
	if (decision.answer !== "accept" || !waits(state, offer))
		return askStaff(state, member, offer);
	const { components } = decision;
	return {
		career: keepNegotiation(state.career, { ...offer, status: "interested" }),
		facts: [answered(offer, "staff", "interested", { components })],
	};
}

/** What the rules say of an offer before its money. */
function forbidden(
	state: MarketState,
	{ kind, from, to, years }: StaffNegotiation,
	current: StaffContract | undefined,
): Rejected | null {
	const { season, day } = state;
	if (kind === "renew" && isShortRenewal(season, years, current))
		return reject("invalid-command", { path: "years" });
	return kind === "buyout" && !canTrade(season, kind, [from, to ?? from], day)
		? reject("window-closed")
		: null;
}

/** The clause of a contract in force: the only way to take them away (F2). */
const clauseOf = (current: StaffContract | undefined, season: number) =>
	current && current.untilSeason >= season ? current.buyout : undefined;

/** The post of the offer, or nothing if it is not one the club can give. */
function postOfOffer(
	{ career }: MarketState,
	member: StaffPerson,
	{ from, post }: StaffProposal,
) {
	if (member.team === from) return post ? undefined : ownPost(career, member);
	return post && reachable(teamPositions(career, from), post)
		? post
		: undefined;
}

/** The offer `proposal` makes, or why there is none, as `draftOffer`. */
export function draftStaffOffer(
	state: MarketState,
	proposal: StaffProposal,
):
	| (DraftOffer<StaffNegotiation, StaffContract> & {
			readonly member: StaffPerson;
	  })
	| Rejected {
	const { season } = state;
	const { from, staff, salary, years, director } = proposal;
	const member = staffIn(state, staff);
	if (!member || (member.team && !season.graph.teams.has(member.team)))
		return reject("wrong-action");
	if (playsUnderContract(state, staff))
		return reject("invalid-command", { path: "staff" });
	const post = postOfOffer(state, member, proposal);
	if (!post) return reject("invalid-command", { path: "post" });
	const next = nextRound(state, from, staff);
	if (!next.ok) return next;
	const { offerId, window, round } = next;
	const to = member.team;
	const kind = to === null ? "sign" : to === from ? "renew" : "buyout";
	const current = staffContractOf(state, staff);
	const fee = kind === "buyout" ? clauseOf(current, season.year) : 0;
	if (fee === undefined) return reject("wrong-action");
	const replaces =
		kind === "renew"
			? undefined
			: analystIn(teamPositions(state.career, from), post);
	const offer: StaffNegotiation = {
		offerId,
		from,
		to,
		staff,
		post,
		...(replaces && { replaces }),
		kind,
		round,
		fee,
		salary,
		years,
		season: season.year,
		window,
		status: "open",
		...(director && { director }),
	};
	const contract = staffContractFor(state, member, offer);
	const refusal =
		forbidden(state, offer, current) ?? limitRefusal(state, offer, contract);
	return { ok: true, member, offer, contract, refusal };
}

/** Makes an offer of any club, or the next round of its last one. */
export function offerStaffFrom(
	state: MarketState,
	proposal: StaffProposal,
): MarketOutcome {
	const draft = draftStaffOffer(state, proposal);
	if (!draft.ok) return draft;
	const { member, offer, contract, refusal } = draft;
	if (refusal) return refusal;
	const { career, facts } = answerTo(state, member, offer);
	return { ok: true, career, facts: [madeFact(offer, contract), ...facts] };
}

/** A free person chooses among the clubs that still can hire them (F1). */
export function chooseStaffClub(state: MarketState, id: StaffId): MarketStep {
	const { career } = state;
	const member = staffIn(state, id);
	if (!member) return { career, facts: [] };
	const offers = career.market.negotiations.filter(
		(offer): offer is StaffNegotiation =>
			"staff" in offer &&
			offer.staff === id &&
			offer.status === "interested" &&
			!limitRefusal(state, offer, staffContractFor(state, member, offer)),
	);
	const weighed = offers.map((offer) => ({
		id: offer.offerId,
		offer: {
			salary: offer.salary,
			sameRegion: prospects(state, member, offer.from).sameRegion,
		},
		...weigh(state, member, offer),
	}));
	const good = weighed.flatMap((own) => (own.answer === "accept" ? [own] : []));
	return answerAll(career, offers, {
		by: "staff",
		choice: bestOffer(good),
		decisions: weighed,
		ask: (now, offer) => askStaff({ ...state, career: now }, member, offer),
	});
}
