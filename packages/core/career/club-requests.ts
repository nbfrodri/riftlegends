import type { PlayerContract, PlayerRequest } from "@rift-legends/contracts";
import { decide, toldDecision } from "../club-ai/decide";
import { leavingLines } from "../club-ai/signing";
import type { RunningSeason } from "../competition/handlers";
import type { Career } from "./career";
import { windowsOf } from "./market-calendar";
import { inTurn, type MarketStep } from "./market-deals";
import { markListed } from "./market-listing";
import {
	contractOf,
	everyone,
	isUsers,
	type MarketState,
	playerIn,
} from "./market-people";
import { purseFor, pursuerFor, type Values } from "./market-pursuit";
import { hush } from "./market-quiet";
import type { Round } from "./market-shortlist";
import { profileOf, type Squad, squadsOf, vacanciesOf } from "./market-squads";
import { pursue } from "./market-talks";
import { meet, refuse } from "./request-ends";
import { benchedIn, missedPostseason } from "./request-thresholds";
import { ask, isStarter, type Opening, withMarket } from "./request-wishes";
import { dayOf } from "./waiting";

// What the players of the AI clubs ask for and how each club answers (plan 52,
// K3; #1763). They ask by the rules of the user's, as a window of their league
// opens, and their club answers at once with what the user could answer.

/**
 * `state` as the manager of `club` has it: the requests are those of the club
 * the career names.
 */
const asManagerOf = (state: MarketState, team: string): MarketState => ({
	...state,
	career: { ...state.career, team, sacked: null },
});

/** Renews him now, if the club wants him on terms he takes. */
function renew(
	state: MarketState,
	squad: Squad,
	{ player: id }: PlayerRequest,
	values: Values,
) {
	const player = playerIn(state, id);
	const purse = purseFor(state, squad.team, vacanciesOf(squad).length);
	if (!player || !purse) return null;
	const { salary = 0 } = contractOf(state, id) ?? {};
	const pursuit = pursuerFor(state, squad, values);
	// His place and his wage are already his.
	const own = {
		...purse,
		wages: purse.wages + salary,
		rosterSpots: purse.rosterSpots + 1,
	};
	const talks = pursue(state, pursuit(player, "keep", squad.level), own);
	return talks.won ? talks : null;
}

/** Puts him up for sale, unless the club would miss him too much (R3). */
function letLeave(
	state: MarketState,
	{ team }: Squad,
	{ player: id }: PlayerRequest,
): MarketStep | null {
	const player = playerIn(state, id);
	if (!player) return null;
	const lines = leavingLines(isStarter(state, player));
	const choice = decide(
		[
			{ id: "list", lines, blocked: [] },
			{ id: "keep", lines: [], blocked: [] },
		],
		profileOf(state, team),
	);
	return choice?.id === "list"
		? markListed(state.career, id, true, toldDecision(choice))
		: null;
}

/** A place is only given by the line-up, which no club chooses yet (#1705). */
function grant(
	state: MarketState,
	squad: Squad,
	request: PlayerRequest,
	values: Values,
): MarketStep | null {
	if (request.kind === "renew") return renew(state, squad, request, values);
	return request.kind === "leave" ? letLeave(state, squad, request) : null;
}

/** The answer of `squad` to one of its players, and what it leaves in him. */
function answer(
	state: MarketState,
	squad: Squad,
	request: PlayerRequest,
	values: Values,
): MarketStep {
	const granted = grant(state, squad, request, values);
	if (!granted)
		return {
			career: refuse(state.career, request, "reject").career,
			facts: [],
		};
	const met = meet({ ...state, career: granted.career }, request);
	return { career: met.career, facts: granted.facts };
}

/** What the players of `squad` ask for today, all of it answered. */
function hear(
	start: MarketState,
	squad: Squad,
	{
		opening,
		renewed,
		values,
	}: {
		readonly opening: Opening | null;
		/** Those who have just signed ask for nothing. */
		readonly renewed: ReadonlySet<string>;
		readonly values: Values;
	},
): MarketStep {
	const state = asManagerOf(start, squad.team);
	const known = new Set(state.career.market.requests);
	const { career: asking } = ask(state, opening);
	const requests = asking.market.requests.filter(
		(request) => known.has(request) || !renewed.has(request.player),
	);
	const heard = inTurn(
		withMarket(asking, { requests }),
		requests.filter((request) => !known.has(request)),
		(career, request) => answer({ ...state, career }, squad, request, values),
	);
	const { team, sacked } = start.career;
	return { career: { ...heard.career, team, sacked }, facts: heard.facts };
}

const NOBODY: ReadonlySet<PlayerContract["player"]> = new Set();

/** The requests of the AI clubs that `asks` picks, and their answers. */
function hearClubs(
	state: MarketState,
	asks: (team: string) => boolean,
	openingOf: (team: string) => Opening | null,
	renewed: ReadonlySet<string> = NOBODY,
): MarketStep {
	const { career } = state;
	const values: Values = new Map();
	const clubs = [...squadsOf(state).clubs.values()].filter(
		({ team }) => !isUsers(career, team) && asks(team),
	);
	return inTurn(career, clubs, (now, squad) =>
		hear({ ...state, career: now }, squad, {
			opening: openingOf(squad.team),
			renewed,
			values,
		}),
	);
}

/**
 * Without the talks of the clubs whose window `opens`: they ask again in
 * another one. The rest keep the rounds they have spent (P3).
 */
const asItOpens = (
	state: MarketState,
	opens: (team: string) => boolean,
	openingOf: (team: string) => Opening,
	renewed?: ReadonlySet<string>,
) => hush(state.career, hearClubs(state, opens, openingOf, renewed), opens);

/** As the preseason opens, after the season that `closed`. */
export function hearInPreseason(
	career: Career,
	closed: RunningSeason,
	renewed: ReadonlySet<string>,
): MarketStep {
	const { season } = career.season;
	if (!season) return { career, facts: [] };
	return asItOpens(
		{ career, season, day: dayOf(career.season) },
		() => true,
		(team) => ({
			benched: benchedIn(closed, team, Number.MAX_SAFE_INTEGER),
			missedSeason: missedPostseason(closed, team),
		}),
		renewed,
	);
}

/** Those denied a move they wanted ask at once, as the user's do (N4). */
export function hearUnsettled(state: MarketState): MarketStep {
	const { career, season } = state;
	const upset = new Set<string>(career.market.unsettled);
	if (!upset.size) return { career, facts: [] };
	const clubs = new Set(
		everyone(season).flatMap(({ id, team }) => (upset.has(id) ? [team] : [])),
	);
	return hearClubs(
		state,
		(team) => clubs.has(team),
		() => null,
	);
}

/** As a window between two splits opens, in the leagues it does today. */
export function hearBetweenSplits(
	career: Career,
	season: RunningSeason,
	{ windows, day }: Round,
): MarketStep {
	const opens = (team: string) =>
		windowsOf(windows, season, team).some(
			({ kind, openDay }) => kind === "between-splits" && openDay === day,
		);
	return asItOpens({ career, season, day }, opens, (team) => ({
		benched: benchedIn(season, team, day),
	}));
}
