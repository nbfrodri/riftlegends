import type { MarketClosed } from "@rift-legends/contracts";
import type { Fact } from "../server/dispatcher";
import type { CareerState } from "./career";
import { directorIn } from "./director-view";
import { clubMarket } from "./market-appraisal";
import { lastWindow, seasonWindows, windowsOf } from "./market-calendar";
import {
	byNewest,
	type MarketFact,
	type MarketFactOf,
	type OfferMade,
	readLog,
	type Signing,
} from "./market-log";
import { marketNegotiations, nextClosing } from "./market-negotiations";
import { type MarketState, offerIdOf } from "./market-people";

// The user's negotiations of this window that are over (plan 17, G1; #1887).

type Answered = MarketFactOf<"market.offerAnswered">;

/** An offer in its last round, with every answer of the window. */
interface Talk {
	readonly made: OfferMade;
	readonly answers: readonly Answered[];
}

function talksOf(facts: readonly MarketFact[]) {
	const talks = new Map<string, Talk>();
	for (const fact of facts) {
		if (fact.type === "market.offerMade") {
			const { answers = [] } = talks.get(fact.offerId) ?? {};
			talks.set(fact.offerId, { made: fact, answers });
		} else if (fact.type === "market.offerAnswered") {
			const talk = talks.get(fact.offerId);
			if (talk)
				talks.set(fact.offerId, {
					...talk,
					answers: [...talk.answers, fact],
				});
		}
	}
	return [...talks.values()];
}

const signingsOf = (facts: readonly MarketFact[]) =>
	facts.flatMap((fact): Signing[] =>
		fact.type === "market.transferred" && fact.to !== null
			? [{ ...fact, person: fact.player, to: fact.to }]
			: [],
	);

const NO_WORD = { answer: null, ask: null };

/** What a club, or the person, said last; an offer that lapses says nothing. */
function lastWord(answers: readonly Answered[], isClub: boolean) {
	const words = answers.flatMap(({ by, answer, ask = null }) =>
		(by === "club") !== isClub || answer === "expired" || answer === "withdrawn"
			? []
			: [{ answer, ask }],
	);
	return words.at(-1) ?? NO_WORD;
}

const personOf = ({ player, staff }: OfferMade) => player ?? staff ?? "";

function outcomeOf(
	{ made, answers }: Talk,
	signings: readonly Signing[],
): MarketClosed[number]["outcome"] {
	const last = answers.at(-1);
	const signed =
		made.kind === "renew"
			? last?.answer === "accept"
			: signings.some(
					({ person, to, position }) =>
						person === personOf(made) &&
						to === made.from &&
						position > made.position,
				);
	if (signed) return "signed";
	if (last?.answer === "withdrawn") return "withdrawn";
	return last?.answer === "reject" ? "refused" : "expired";
}

/** The day it was over: that of its last fact, or when the window closed. */
function endOf(
	state: MarketState,
	{ made, answers }: Talk,
	outcome: MarketClosed[number]["outcome"],
) {
	const last = answers.at(-1);
	const day = last?.day ?? null;
	if (day === null || outcome !== "expired" || last?.answer === "expired")
		return day;
	const windows = seasonWindows(state.season);
	const both = [made.from, made.to].flatMap((club) =>
		windowsOf(windows, state.season, club),
	);
	const closing = nextClosing(both, day);
	return closing !== null && closing <= state.day ? closing : day;
}

/** Whether their club renewed or released them with the offer to answer. */
function endedBy(
	facts: readonly MarketFact[],
	{ made, answers }: Talk,
): MarketClosed[number]["ended"] {
	const last = answers.at(-1);
	if (last?.answer !== "expired") return null;
	const act = facts.find(
		(fact) =>
			(fact.type === "contract.renewed" || fact.type === "contract.released") &&
			(fact.player ?? fact.staff) === personOf(made) &&
			fact.position > made.position &&
			fact.position < last.position,
	);
	if (!act) return null;
	return act.type === "contract.renewed" ? "renewed" : "released";
}

function closedRows(
	state: MarketState,
	talk: Talk,
	facts: readonly MarketFact[],
	signings: readonly Signing[],
): MarketClosed {
	const { made, answers } = talk;
	const { offerId, from, to, kind, fee, salary, years } = made;
	const outcome = outcomeOf(talk, signings);
	const day = endOf(state, talk, outcome);
	const club = lastWord(answers, true);
	const chosen = signings.find(
		(signing) =>
			signing.person === personOf(made) &&
			signing.to !== from &&
			signing.day === day,
	);
	// Whoever's club says no is not asked, whatever he said of less.
	const isAsked =
		from !== state.career.team ||
		club.answer === null ||
		club.answer === "accept";
	const person = isAsked ? lastWord(answers, false) : NO_WORD;
	const row = {
		offerId,
		from,
		to,
		kind,
		fee,
		salary,
		years,
		outcome,
		club: club.answer,
		person: person.answer,
		asked: { club: club.ask, person: person.ask },
		ended: endedBy(facts, talk),
		chose: chosen?.to ?? null,
		day,
		...directorIn(made, outcome === "signed", answers.at(-1)?.limit),
	};
	const { player, staff, post } = made;
	if (player !== undefined) return [{ ...row, player }];
	return staff !== undefined && post ? [{ ...row, staff, post }] : [];
}

/** `market.closed` (G1): the user's negotiations that are over. */
export function marketClosed(
	career: CareerState,
	rows: readonly Fact[],
): MarketClosed | null {
	const state = clubMarket(career);
	if (!state) return null;
	const { team } = state.career;
	const { facts, signings, clubAt } = readLog(rows, team);
	const joined = [...signingsOf(facts), ...signings];
	const goesOn = new Set(
		(marketNegotiations(career) ?? []).flatMap(({ offerId, status }) =>
			status === "your-turn" || status === "waiting" ? [offerId] : [],
		),
	);
	const windows = seasonWindows(state.season);
	const isCurrent = ({ offerId, from, ...made }: OfferMade) => {
		const own = windowsOf(windows, state.season, from);
		const window = lastWindow(own, state.day);
		const { year } = state.season;
		return (
			offerId ===
			offerIdOf(year, window, from, personOf({ offerId, from, ...made }))
		);
	};
	return talksOf(facts)
		.filter(
			({ made }) =>
				(made.from === team || made.to === team) &&
				// Before the user came, they were another manager's.
				clubAt(made.position) === team &&
				!goesOn.has(made.offerId) &&
				isCurrent(made),
		)
		.reverse()
		.flatMap((talk) => closedRows(state, talk, facts, joined))
		.sort(byNewest);
}
