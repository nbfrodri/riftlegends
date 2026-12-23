import {
	MAX_ROUNDS,
	type StaffContract,
	type StaffId,
	type StaffPost,
} from "@rift-legends/contracts";
import { releaseContract } from "../finance/limits";
import { bestOffer } from "../market/decision";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import { reachable } from "../staff/positions";
import {
	answered,
	answerWith,
	inRound,
	keepNegotiation,
	limitRefusal,
	type Rejected,
	refusedBy,
} from "./market-answers";
import { awaitsAnswer, clubFinances } from "./market-budget";
import { canTrade, isWindowOpen } from "./market-calendar";
import { answerAll } from "./market-choice";
import {
	expireOffers,
	type MarketStep,
	paidFacts,
	personOf,
	type StaffNegotiation,
	settleDeal,
	signedTerms,
	withMarketFacts,
} from "./market-deals";
import { leagueOf, type MarketState, prospects } from "./market-people";
import {
	isUsers,
	type MarketOutcome,
	madeFact,
	nextRound,
} from "./negotiation";
import { coverHeadCoach, keepPosts, placeHired, teamPositions } from "./staff";
import {
	isInSquad,
	ownPost,
	playsUnderContract,
	type StaffPerson,
	staffContractFor,
	staffContractOf,
	staffIn,
	weigh,
} from "./staff-people";

// How a club hires, renews and sacks its staff (plan 29, hiring, F1 to F7, E1
// and E2; #1941), with the offers, limits and contracts of the players. The
// rules are the same for the user's club and the AI's.

/** What a club offers a member of the staff; the fee is never a choice. */
export interface StaffProposal {
	readonly from: string;
	readonly staff: StaffId;
	/** Only to hire: a renewal is for the post they hold (F5). */
	readonly post?: StaffPost;
	readonly salary: number;
	readonly years: number;
}

/** Those in the squad of the club they leave as staff leave it too. */
const leftSquad = (state: MarketState, id: StaffId, team: string | null) =>
	team !== null && isInSquad(state, id, team)
		? [{ type: "contract.released", player: id, team }]
		: [];

/** The user's club keeps its posts as they are when someone leaves it (E2). */
const beforeLeaving = (state: MarketState, team: string | null): MarketState =>
	team !== null && isUsers(state.career, team)
		? { ...state, career: keepPosts(state.career, team) }
		: state;

/** An AI club that lost its head coach has another at once (P8). */
function afterLeaving(
	{ career: before }: MarketState,
	{ career, facts }: MarketStep,
	team: string | null,
): MarketStep {
	if (team === null || isUsers(career, team)) return { career, facts };
	const covered = coverHeadCoach(career, team, teamPositions(before, team));
	return { career: covered.career, facts: [...facts, ...covered.facts] };
}

function closeStaffDeal(
	start: MarketState,
	deal: StaffNegotiation,
	contract: StaffContract,
): MarketStep {
	const { kind, from, to, staff, post, fee } = deal;
	const terms = signedTerms(contract);
	if (kind === "renew")
		return settleDeal(start, deal, contract, [
			{ type: "contract.renewed", staff, team: from, contract: terms },
		]);
	const left = beforeLeaving(start, to);
	const state = { ...left, career: keepPosts(left.career, from) };
	const signed: Emitted = {
		type: "staff.signed",
		person: staff,
		from: to,
		to: from,
		post,
		fee,
		contract: terms,
	};
	const settled = afterLeaving(
		state,
		settleDeal(state, deal, contract, [
			signed,
			...paidFacts(deal, { staff }),
			...leftSquad(state, staff, to),
		]),
		to,
	);
	const placed = placeHired(settled.career, from, { person: staff, post });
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
function waits(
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
	// As with the players, a renewal lasts at least what is left (F5).
	if (
		kind === "renew" &&
		current &&
		season.year + years - 1 < current.untilSeason
	)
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

/** Makes an offer of any club, or the next round of its last one. */
export function offerStaffFrom(
	state: MarketState,
	proposal: StaffProposal,
): MarketOutcome {
	const { season } = state;
	const { from, staff, salary, years } = proposal;
	const member = staffIn(state, staff);
	if (!member || (member.team && !season.graph.teams.has(member.team)))
		return reject("wrong-action");
	if (playsUnderContract(state, staff))
		return reject("invalid-command", { path: "staff" });
	const post = postOfOffer(state, member, proposal);
	if (!post) return reject("invalid-command", { path: "post" });
	const { offerId, window, previous, round } = nextRound(state, from, staff);
	if (previous?.status === "over" || round > MAX_ROUNDS)
		return reject("negotiation-over");
	const to = member.team;
	const kind = to === null ? "sign" : to === from ? "renew" : "buyout";
	const current = staffContractOf(state, staff);
	const fee = kind === "buyout" ? clauseOf(current, season.year) : 0;
	if (fee === undefined) return reject("wrong-action");
	const offer: StaffNegotiation = {
		offerId,
		from,
		to,
		staff,
		post,
		kind,
		round,
		fee,
		salary,
		years,
		season: season.year,
		window,
		status: "open",
	};
	const contract = staffContractFor(state, member, offer);
	const refusal =
		forbidden(state, offer, current) ?? limitRefusal(state, offer, contract);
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
		{ type: "contract.released", staff, team },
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
		...leftSquad(state, staff, team),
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
