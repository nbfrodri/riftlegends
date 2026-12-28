import type { BoardObjective } from "@rift-legends/contracts";
import type { RunningSeason } from "../../competition/handlers";
import type { Emitted } from "../../server/dispatcher";
import type { Career } from "../career";
import { clubFinances, seasonWages } from "../market-budget";
import { midDay } from "../market-commands";
import { inTurn, type MarketStep } from "../market-deals";
import {
	everyone,
	leagueOf,
	type MarketState,
	playerIn,
	startersOf,
} from "../market-people";
import { fairSalary, valueIn } from "../market-value";
import { resolveObjectives } from "../objectives";
import { nextDay } from "../season-days";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import { clubNow, today } from "./club-now";
import { applyFacts, effectFacts } from "./effects";
import { eventsOf } from "./odds";
import { closingOf, type OfferedOption } from "./offer";
import type { BetOn, Target } from "./shape";
import {
	type OpenDilemma,
	type Promised,
	type Step,
	unchanged,
	withState,
} from "./state";

// How what an answer left pending ends (plan 55, P1 to P3 and §4; #2088). Each
// command compares the career before and after it: a promise or a bet is
// settled once, by what happened, with a fact and the money it moves.

/** What `option` leaves pending, with what will tell if it is kept. */
export function promiseOf(
	state: MarketState,
	{ id, situation, objective, about }: OpenDilemma,
	{ later }: OfferedOption,
): Promised | null {
	const { career, season } = state;
	const club = clubNow(career);
	if (!later || !club) return null;
	const until = closingOf(later.on, club) ?? undefined;
	const [person] = later.on.kind === "offerRenewal" ? about : [];
	return {
		...{ dilemma: id, situation, season: season.year },
		...(objective !== undefined && { objective }),
		...(person !== undefined && { person }),
		...(until !== undefined && { until }),
		...(later.on.kind === "signStarter" && {
			bar: Object.fromEntries(
				startersOf(state, career.team).map(({ role, level }) => [role, level]),
			),
		}),
		...later,
	};
}

type Ending = "kept" | "broken" | "won" | "lost" | "void";

/** A command that took the career from `before` to `career`. */
interface Change {
	readonly before: Career;
	readonly career: Career;
	readonly season: RunningSeason;
	readonly promise: Promised;
	/** Whether the career is already in another season than it was given in. */
	readonly isPast: boolean;
	/** Whether the season it was given in has nothing left to play. */
	readonly isOver: boolean;
	/** Whether the window it counts on is over, once no day is half played. */
	readonly isClosed: boolean;
}

const keptIf = (isKept: boolean): Ending => (isKept ? "kept" : "broken");

/** The verdict on `objective` in the season of the promise: no, once it ends. */
function meets(
	{ career, season, isPast, isOver }: Change,
	objective: BoardObjective | undefined,
) {
	if (isPast) return false;
	const [verdict] = objective
		? resolveObjectives(season, career.team, [objective], [])
		: [];
	// A split the club did not play has none.
	return verdict?.met ?? (isOver ? false : undefined);
}

/** Whether the club reached `target` in the split of the promise. */
function reaches(change: Change, target: Target) {
	const { career, promise } = change;
	const split = career.objectives.find(({ id }) => id === promise.objective);
	return meets(
		change,
		split?.kind === "placement" ? { ...split, target } : undefined,
	);
}

const qualifies = (change: Change) =>
	meets(change, {
		...{ id: "qualify", kind: "qualify" },
		to: eventsOf(change.season, change.career.team),
	});

/** Whether the first series of the club's to end since `before` was won. */
function winsSeries({ before, career: { team }, season }: Change) {
	const known = before.season.season?.records;
	const played = [...season.records.values()].find(
		({ id, teams }) => teams.includes(team) && !known?.has(id),
	);
	return played && played.winner === team;
}

/** Whether somebody better than who played his position has just signed. */
function hasBetter({ before, career: { team }, season, promise }: Change) {
	const squad = new Set(
		(before.season.season ? everyone(before.season.season) : []).flatMap(
			(player) => (player.team === team ? [player.id] : []),
		),
	);
	return everyone(season).some(
		({ id, role, level, team: club }) =>
			club === team && !squad.has(id) && level > (promise.bar?.[role] ?? 0),
	);
}

function fitsCap({ career, season }: Change) {
	const club = clubFinances({ career, season }, career.team);
	return !!club && seasonWages(club).value <= club.wageCap;
}

/** The negotiation with the person of the promise that `is` picks, if any. */
const talksOf = (
	{ market }: Career,
	{ person }: Promised,
	is: (offer: Career["market"]["negotiations"][number]) => boolean,
) =>
	market.negotiations.find(
		(offer) => "player" in offer && offer.player === person && is(offer),
	);

/** Whether the club has just offered him to renew for what he is worth (P2). */
function offersFairly({ before, career, promise }: Change) {
	const renewal = (of: Career) =>
		talksOf(
			of,
			promise,
			({ kind, from }) => kind === "renew" && from === career.team,
		);
	const [last, offer] = [renewal(before), renewal(career)];
	const { season } = before.season;
	if (!offer || !season || !("player" in offer)) return false;
	if (offer.offerId === last?.offerId && offer.round === last.round)
		return false;
	const state = { career: before, season, day: dayOf(before.season) };
	const player = playerIn(state, offer.player);
	const league = leagueOf(state, career.team);
	return (
		!!player &&
		offer.salary >= fairSalary(valueIn(state, player, league), league)
	);
}

/**
 * What became of the person to renew. To retire or to leave by his clause is
 * nobody's fault (P3); to be sold or released is the user's own act.
 */
function renewalEnding(change: Change): Ending | undefined {
	const { career, season, promise, isPast } = change;
	const { team } = career;
	const person = everyone(season).find(({ id }) => id === promise.person);
	if (!person) return "void";
	if (offersFairly(change)) return "kept";
	if (isPast) return "broken";
	if (person.team === team) return undefined;
	const paid = talksOf(
		career,
		promise,
		({ kind, to, signed }) => kind === "buyout" && to === team && !!signed,
	);
	return paid ? "void" : "broken";
}

const WINS: Readonly<Record<BetOn, (change: Change) => boolean | undefined>> = {
	final: (change) => reaches(change, "final"),
	qualify: qualifies,
	nextSeries: winsSeries,
};

function betEnding(change: Change, on: BetOn): Ending | undefined {
	const won = WINS[on](change);
	if (won === undefined) return undefined;
	return won ? "won" : "lost";
}

function placeEnding(change: Change, target: Target): Ending | undefined {
	const met = reaches(change, target);
	return met === undefined ? undefined : keptIf(met);
}

/** How the promise or the bet ends with this command, if it does. */
function endingOf(change: Change): Ending | undefined {
	const { on } = change.promise;
	const { isClosed } = change;
	switch (on.kind) {
		case "place":
			return placeEnding(change, on.target);
		case "bet":
			return betEnding(change, on.on);
		case "noSignings":
			return isClosed ? "kept" : undefined;
		case "signStarter":
			if (hasBetter(change)) return "kept";
			return isClosed ? "broken" : undefined;
		case "wagesUnderCap":
			return isClosed ? keptIf(fitsCap(change)) : undefined;
		case "offerRenewal":
			return renewalEnding(change);
		default:
			return on satisfies never;
	}
}

/** The career once the promise ended so, with what that moves. */
function close(change: Change, outcome: Ending): MarketStep {
	const { career, season, promise } = change;
	const { dilemma, objective, kept, broken } = promise;
	const settled: Emitted = {
		...{ type: "dilemma.settled", id: dilemma, outcome },
		...(outcome === "void" && { reason: "personLeft" }),
	};
	const ends = { kept, won: kept, broken, lost: broken, void: [] }[outcome];
	const effects = effectFacts(ends, {
		...{ dilemma, team: career.team, season: promise.season },
		...(objective !== undefined && { objective }),
	});
	const day = dayOf(career.season);
	return {
		career: withState(applyFacts({ career, season, day }, effects), {
			promises: career.dilemmas.promises.filter((other) => other !== promise),
		}),
		facts: [settled, ...effects],
	};
}

/** Settles what a command that started from `before` has decided (P1). */
export const settle =
	(before: Career): Step =>
	(after) =>
		inTurn(after, after.dilemmas.promises, (career, promise) => {
			const { season } = career.season;
			if (!season) return unchanged(career);
			const isPast = season.year > promise.season;
			const change = {
				...{ before, career, season, promise, isPast },
				isOver: isPast || nextDay(career.season) === undefined,
				isClosed:
					promise.until !== undefined &&
					!midDay(career.season) &&
					today(career, season) > promise.until,
			};
			const ending = endingOf(change);
			return ending ? close(change, ending) : unchanged(career);
		});

/**
 * Gives back each raise whose day has passed, once: another line with the same
 * decision tells it (D5). It is the club's, whoever manages it by then. It
 * waits for a day to close, so a day played in batches tells the same.
 */
export const giveBack: Step = (career) => {
	const { season } = career.season;
	const { adjustments = [] } = career.finances ?? {};
	if (!season || midDay(career.season)) return unchanged(career);
	const day = dayOf(career.season);
	const due = adjustments.filter(
		({ until, season: of, team, kind, amount, dilemma }) =>
			until !== undefined &&
			calendarDay(of, until) < calendarDay(season.year, day) &&
			!adjustments.some(
				(other) =>
					other.team === team &&
					other.kind === kind &&
					other.dilemma === dilemma &&
					other.amount === -amount,
			),
	);
	if (!due.length) return unchanged(career);
	const facts = due.map(({ until: _, amount, ...line }) => ({
		...{ type: "finance.adjusted", ...line, amount: -amount },
	}));
	return { career: applyFacts({ career, season, day }, facts), facts };
};
