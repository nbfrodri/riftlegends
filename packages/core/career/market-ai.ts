import { min } from "../math/int";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import { isMarketDay, tradersOn } from "./market-calendar";
import { inTurn, type MarketStep } from "./market-deals";
import { chooseClub, on } from "./market-free-agents";
import { type MarketState, playerIn } from "./market-people";
import { purseFor } from "./market-pursuit";
import {
	type Day,
	openDay,
	type Round,
	shortlist,
	waitingFor,
	windowOn,
} from "./market-shortlist";
import {
	type Gap,
	gapsOf,
	type Squad,
	squadsOf,
	vacanciesOf,
} from "./market-squads";
import { pursue } from "./market-talks";
import { isUsers } from "./negotiation";

// What the AI clubs do in a round of the market (plan 17, M1, M2, W4 and W5;
// #1619, #1742): each one goes for the players it lacks, and the last day it
// can sign, it completes its squad.

/** The players a club approaches for a position in one round. */
const MAX_APPROACHES = 3;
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
			: gapsOf(squad);
	const awaited = new Set(
		start.market.negotiations.flatMap((offer) =>
			"player" in offer && offer.from === club && awaitsAnswer(offer)
				? [playerIn(state, offer.player)?.role]
				: [],
		),
	);
	const open = gaps.filter(({ role }) => !awaited.has(role));
	return inTurn(start, open, (career, gap) =>
		approach(
			on(career, round.day),
			round,
			squad,
			gap,
			vacancies.filter((other) => other !== gap).length,
		),
	);
}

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
		goShopping(career, day, team),
	);
}

/** Signs the best player it can for a vacancy, today (W5). */
function fill(
	start: Career,
	round: Day,
	club: string,
	gap: Gap,
	others: number,
): MarketStep {
	const state = on(start, round.day);
	const squad = squadsOf(state).clubs.get(club);
	const purse = purseFor(state, club, others);
	if (!squad || !purse) return { career: start, facts: [] };
	let career = start;
	const facts = [];
	for (const target of shortlist(state, round, squad, gap, purse)) {
		const talks = pursue(on(career, round.day), target, purse);
		career = talks.career;
		facts.push(...talks.facts);
		const now = on(career, round.day);
		const player = playerIn(now, target.player.id);
		if (player?.team === null && talks.won) {
			const chosen = chooseClub(
				now,
				player,
				waitingFor(career, player.id).filter((offer) => "player" in offer),
			);
			career = chosen.career;
			facts.push(...chosen.facts);
		}
		if (playerIn(on(career, round.day), target.player.id)?.team === club) break;
	}
	return { career, facts };
}

/**
 * Completes the squads of the clubs that can sign today and not tomorrow: as
 * their window closes or an international locks them (W3, W5). A club that can
 * pay nobody would first release or sell a substitute here (#1763, with #1882
 * and #1883).
 */
export function completeSquads(start: Career, round: Round): MarketStep {
	const state = on(start, round.day);
	const short = aiClubs(state).filter((squad) => vacanciesOf(squad).length);
	if (!short.length) return { career: start, facts: [] };
	const day = openDay(state, round, "lastDay");
	const tomorrow = tradersOn(state.season, "transfer", round.day + 1);
	const last = short
		.filter(({ team }) => day.trades(team) && !tomorrow(team))
		.sort(byUrgency);
	return inTurn(start, last, (career, squad) => {
		const gaps = vacanciesOf(squad);
		return inTurn(career, gaps, (now, gap) =>
			fill(now, day, squad.team, gap, gaps.length - 1 - gaps.indexOf(gap)),
		);
	});
}
