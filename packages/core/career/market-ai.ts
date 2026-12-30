import type { ClubDecision, Role } from "@rift-legends/contracts";
import { NEEDS } from "../club-ai/signing";
import { min } from "../math/int";
import type { Career } from "./career";
import { isMarketDay, windowsOf } from "./market-calendar";
import { clubTurn } from "./market-comparison";
import { awaitedBy } from "./market-cover";
import { inTurn, type MarketStep } from "./market-deals";
import { fillAtLast } from "./market-fill";
import { on } from "./market-free-agents";
import { setListedFrom } from "./market-listing";
import { trimSquad } from "./market-partings";
import { isUsers, type MarketState } from "./market-people";
import { purseFor } from "./market-pursuit";
import {
	type Day,
	openDay,
	type Round,
	shortlist,
	waitingFor,
} from "./market-shortlist";
import {
	type Gap,
	gapsOf,
	profileOf,
	type Squad,
	squadsOf,
	vacanciesOf,
} from "./market-squads";
import { pursue } from "./market-talks";

// What the AI clubs do in a round of the market (plan 17, M1, M2, W4 and W5;
// #1619, #1742): each one goes for the players it lacks, and the last day it
// can sign, it completes its squad.

/** The players a club approaches for a position in one round. */
const MAX_APPROACHES = 3;

const windowOn = (
	{ season }: Pick<MarketState, "season">,
	{ windows, day }: Round,
	club: string,
) =>
	windowsOf(windows, season, club).find(
		(window) => window.openDay <= day && day <= window.closeDay,
	);

const aiClubs = (state: MarketState): Squad[] =>
	[...squadsOf(state).clubs.values()].filter(
		({ team }) => !isUsers(state.career, team),
	);

/** The most urgent first: vacancies, then the weakest position (M1). */
const byUrgency = (a: Squad, b: Squad) => {
	const missing = (squad: Squad) => vacanciesOf(squad).length;
	const weakest = ({ starters, level }: Squad) =>
		[...starters.values()].reduce(
			(lowest, starter) => min(lowest, starter.level - level),
			0,
		);
	return (
		missing(b) - missing(a) ||
		weakest(a) - weakest(b) ||
		b.level - a.level ||
		(a.team < b.team ? -1 : 1)
	);
};

/** Goes for the players of the shortlist until one of them says yes. */
function approach(
	start: MarketState,
	round: Day,
	squad: Squad,
	gap: Gap,
	others: number,
): MarketStep {
	const purse = purseFor(start, squad.team, others);
	const step: MarketStep = { career: start.career, facts: [] };
	if (!purse) return step;
	const targets = shortlist(start, round, squad, gap, purse);
	let { career } = start;
	const facts = [];
	for (const target of targets.slice(0, MAX_APPROACHES)) {
		const talks = pursue(on(career, round.day), target, purse);
		career = talks.career;
		facts.push(...talks.facts);
		if (talks.won || waitingFor(career, target.player.id).length) break;
	}
	return { career, facts };
}

const awaits = (state: MarketState, club: string, role: Role) =>
	state.career.market.negotiations.some(awaitedBy(state, club, role));

/** A club's offers of the day: its vacancies and, without any, its weaknesses. */
function goShopping(start: Career, round: Day, club: string): MarketStep {
	const state = on(start, round.day);
	const squad = squadsOf(state).clubs.get(club);
	if (!squad) return { career: start, facts: [] };
	const vacancies = vacanciesOf(squad);
	const window = windowOn(state, round, club);
	// Between two splits only a real gap moves a club (W4).
	const gaps =
		vacancies.length || window?.kind !== "offseason"
			? vacancies
			: gapsOf(squad, profileOf(state, club));
	const open = gaps.filter(({ role }) => !awaits(state, club, role));
	const offers = inTurn(start, open, (career, gap) =>
		approach(
			on(career, round.day),
			round,
			squad,
			gap,
			vacancies.filter((other) => other !== gap).length,
		),
	);
	const unmet = open.some(
		(gap) => !gap.starter && !goesFor(on(offers.career, round.day), club, gap),
	);
	if (!unmet) return offers;
	const sale = sellSpares(on(offers.career, round.day), club);
	return { career: sale.career, facts: [...offers.facts, ...sale.facts] };
}

/** Whether the club has signed someone for the gap or waits for his answer. */
function goesFor(state: MarketState, club: string, { role }: Gap) {
	return (
		squadsOf(state).clubs.get(club)?.starters.has(role) ||
		awaits(state, club, role)
	);
}

/** Why a spare player goes up for sale: the position the club lacks. */
const MAKING_ROOM: ClubDecision = { points: { need: NEEDS.vacancy } };

/** Puts up for sale whoever the club does not need, to pay for what it lacks. */
const sellSpares = (state: MarketState, team: string): MarketStep =>
	inTurn(state.career, squadsOf(state).sparesOf(team), (career, { id }) => {
		const listed = setListedFrom(
			{ ...state, career },
			{ team, player: id, listed: true, decision: MAKING_ROOM },
		);
		return listed.ok ? listed : { career, facts: [] };
	});

const trim = (career: Career, { day }: Day, club: string) =>
	trimSquad(on(career, day), club);

/** The offers of every AI club whose league has a round today. */
export function offersOf(start: Career, round: Round): MarketStep {
	const state = on(start, round.day);
	const day = openDay(state, round, "vacancy");
	const clubs = aiClubs(state)
		.filter(({ team }) => {
			const window = windowOn(state, day, team);
			return window && isMarketDay(window, day.day) && day.trades(team);
		})
		.sort(byUrgency);
	return inTurn(start, clubs, (career, { team }) =>
		clubTurn(career, day, team, (before, today, club) =>
			inTurn(before, [trim, goShopping], (now, act) => act(now, today, club)),
		),
	);
}

/**
 * Completes the squads of the clubs that cannot sign tomorrow, as their window
 * closes or an international locks them (W3, W5). Out of a window, only its
 * last resort is left to a club: the one the user has just left can be short.
 */
export function completeSquads(start: Career, round: Round): MarketStep {
	const state = on(start, round.day);
	const short = aiClubs(state).filter((squad) => vacanciesOf(squad).length);
	if (!short.length) return { career: start, facts: [] };
	const day = openDay(state, round, "lastDay");
	const last = short.filter(({ team }) => !day.tradesNext(team));
	return inTurn(start, last.sort(byUrgency), (career, squad) => {
		const gaps = vacanciesOf(squad);
		return clubTurn(career, day, squad.team, (before, today, club) =>
			inTurn(before, gaps, (now, gap) =>
				fillAtLast(now, today, club, gap, gaps.length - 1 - gaps.indexOf(gap)),
			),
		);
	});
}
