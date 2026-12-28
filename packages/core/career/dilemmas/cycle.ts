import type { RunningSeason } from "../../competition/handlers";
import type { Emitted } from "../../server/dispatcher";
import type { Career, CareerSetup } from "../career";
import { clubPeople } from "../contracts";
import { following } from "../follow";
import { inTurn, type MarketStep } from "../market-deals";
import type { ObjectiveVerdict } from "../objectives";
import { dayOf } from "../waiting";
import { splitObjective, today } from "./club-now";
import { ask, pass } from "./open";
import { giveBack, pledgeOf, settle } from "./settle";
import type { ClubEvent, Situation } from "./shape";
import { withdrawSignings } from "./signings";
import {
	NO_DILEMMAS,
	nextReserved,
	type OpenDilemma,
	type Step,
	unchanged,
	withState,
} from "./state";

// The cycle of a decision in the career (plan 55, §2 and §5; #2087): what
// happens is noted when it does, a pass opens a question once its day is over,
// and it lapses on its own. See `open.ts` and `answer.ts`.

/** Nobody answered in time: the same as saying nothing (R2). */
function lapse(career: Career): MarketStep {
	const { open } = career.dilemmas;
	if (!open) return unchanged(career);
	return {
		career: withState(career, { open: null }),
		facts: [{ type: "dilemma.answered", id: open.id, option: null }],
	};
}

/** A question of `team`, or what was promised in one, comes to nothing. */
const voided = (
	about: ReturnType<typeof pledgeOf> | OpenDilemma,
	team: string,
	reason: string,
): Emitted => ({
	...{ type: "dilemma.settled", id: about.id, situation: about.situation },
	...("on" in about && about),
	...{ team, outcome: "void", reason },
});

/**
 * The user has left the club: the money and the objectives of their decisions
 * stay in it, and nothing else of them counts any more (K5).
 */
const leaveClub =
	({ team }: Career): Step =>
	(career) => {
		const { open, events, promises } = career.dilemmas;
		const ended = [...(open ? [open] : []), ...promises.map(pledgeOf)];
		if (!ended.length && !events.length) return unchanged(career);
		const reason = career.sacked ? "sacked" : "clubLeft";
		return {
			career: withState(career, { open: null, events: [], promises: [] }),
			facts: ended.map((about) => voided(about, team, reason)),
		};
	};

/** What the verdict tells the catalogue, with the objective it judged. */
function eventOf(
	career: Career,
	season: RunningSeason,
	verdict: ObjectiveVerdict,
): ClubEvent[] {
	const day = today(career, season);
	if (!verdict.met) return [{ kind: "objectiveMissed", day }];
	const objective = career.objectives.find(
		({ id }) => id === verdict.objective,
	);
	return objective?.kind === "placement" && "placement" in verdict
		? [
				{
					...{ kind: "objectiveMet", day },
					asked: splitObjective(season, objective),
					placement: verdict.placement,
				},
			]
		: [];
}

/** Notes only what some of `situations` can come from. */
function note(
	career: Career,
	situations: readonly Situation[],
	happened: readonly ClubEvent[],
): Career {
	const events = happened.filter(({ kind }) =>
		situations.some(({ when }) => when.event === kind),
	);
	return events.length
		? withState(career, { events: [...career.dilemmas.events, ...events] })
		: career;
}

const verdictsSince = (before: Career, { verdicts }: Career) =>
	verdicts === before.verdicts ? [] : verdicts.slice(before.verdicts.length);

/**
 * Whom a question or an event is about has left the club since `before`, with
 * or without a contract (R6). What happens as they leave is noted later.
 */
const afterLeaving =
	(before: Career): Step =>
	(career) => {
		const { open, events } = career.dilemmas;
		const isAbout = open?.about.length || events.some(({ about }) => about);
		if (
			!isAbout ||
			before.season.season?.content === career.season.season?.content
		)
			return unchanged(career);
		const peopleOf = (of: Career) => {
			const { players, staff } = clubPeople(of, career.team);
			return new Set([...players, ...staff]);
		};
		const [had, has] = [peopleOf(before), peopleOf(career)];
		const lost = (about: readonly string[] = []) =>
			about.some((id) => had.has(id) && !has.has(id));
		const isVoid = open !== null && lost(open.about);
		const left = events.filter(({ about }) => !lost(about));
		if (!isVoid && left.length === events.length) return unchanged(career);
		return {
			career: withState(career, {
				open: isVoid ? null : open,
				events: left,
			}),
			facts: isVoid ? [voided(open, career.team, "personLeft")] : [],
		};
	};

/**
 * A series of the user's starts: the first since the question opened is a stop
 * at which they see it, and with the second it lapses (S7). One that bets on
 * the next series lapses with the first (P6).
 */
const afterStarting =
	(situations: readonly Situation[], before: Career): Step =>
	(career) => {
		const { open } = career.dilemmas;
		const pending = career.season.season?.pending;
		if (!open || !pending || pending === before.season.season?.pending)
			return unchanged(career);
		const row = situations.find(({ id }) => id === open.situation);
		return open.begun || row?.until === "nextSeries"
			? lapse(career)
			: {
					career: withState(career, { open: { ...open, begun: true } }),
					facts: [],
				};
	};

/** What the word of signing nobody forbids since a position was filled. */
const keepWord: Step = (career) => {
	const { season } = career.season;
	return season && career.dilemmas.promises.length
		? withdrawSignings({ career, season, day: dayOf(career.season) })
		: unchanged(career);
};

/** The decisions after a command took the career from `before` to `after`. */
function followDilemmas(
	setup: CareerSetup,
	before: Career,
	after: Career,
): MarketStep {
	const { dilemmas: situations = [] } = setup;
	const { season } = after.season;
	if (before.team !== after.team || before.sacked !== after.sacked)
		return inTurn<Step>(after, [giveBack, leaveClub(before)], (career, step) =>
			step(career),
		);
	if (!season || after.sacked) return giveBack(after);
	const noting: Step = (career) =>
		unchanged(
			note(
				career,
				situations,
				verdictsSince(before, after).flatMap((verdict) =>
					eventOf(after, season, verdict),
				),
			),
		);
	return inTurn<Step>(
		after,
		[
			giveBack,
			afterLeaving(before),
			keepWord,
			settle(before),
			noting,
			afterStarting(situations, before),
			pass(setup, before),
		],
		(career, step) => step(career),
	);
}

/** A command after which the decisions are looked at, in its own block. */
export const withDilemmas = following((before, after, setup) =>
	followDilemmas(setup, before, after),
);

/** What carries over to the season that opens: the count starts again (K8). */
const turnSeason: Step = (career) => {
	const { dilemmas, season: session } = career;
	const year = session.season?.year ?? 0;
	return unchanged(
		dilemmas === NO_DILEMMAS
			? career
			: withState(career, {
					past: dilemmas.past.filter(({ season }) => season >= year - 1),
					reserved: nextReserved(dilemmas),
				}),
	);
};

/**
 * The decisions as `career.nextSeason` goes from `closed` to `career`: the one
 * nobody answered lapses, and the preseason brings its own.
 */
export function openSeasonDilemmas(
	setup: CareerSetup,
	closed: Career,
	career: Career,
): MarketStep {
	const { dilemmas: situations = [] } = setup;
	const { season } = career.season;
	const preseason: Step = (turned) =>
		season && !turned.sacked
			? ask(setup)(
					note(turned, situations, [
						{ kind: "preseason", day: today(turned, season) },
					]),
				)
			: unchanged(turned);
	return inTurn<Step>(
		career,
		[lapse, afterLeaving(closed), settle(closed), turnSeason, preseason],
		(next, step) => step(next),
	);
}
