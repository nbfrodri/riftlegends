import type { DilemmaFigures } from "@rift-legends/contracts";
import type { RunningSeason } from "../../competition/handlers";
import { projectSchedule } from "../../competition/season-views";
import { stageKey } from "../../competition/stage-model";
import type { Career, CareerSetup } from "../career";
import { midDay } from "../market-commands";
import { nextDay } from "../season-days";
import { dayOf } from "../waiting";
import { calendarDay, calendarWeek } from "../weeks";
import { clubNow, nextObjective } from "./club-now";
import { oddsOf } from "./odds";
import { needsObjective } from "./offer";
import {
	type DilemmaInput,
	isRecent,
	type PickedDilemma,
	pickDilemma,
} from "./pick";
import { hasRounds } from "./renewal";
import type { ClubEvent, ClubNow, Situation } from "./shape";
import { reservedOf, type Step, unchanged, withState } from "./state";

// How a question opens (plan 55, §2; #2087): a pass once a day is over, at the
// end of each week and after the user's big series.

const TEXTS = 3;

/** Whether the command that led from `before` closed a day (K4). */
const closesDay = (before: Career, { season }: Career) =>
	!midDay(season) &&
	(dayOf(before.season) !== dayOf(season) || midDay(before.season));

/** Whether the season has no other day in this week. */
function endsWeek(
	{ season: session, searches }: Career,
	{ year }: RunningSeason,
) {
	const next = nextDay(session, searches);
	const weekOf = (day: number) => calendarWeek(calendarDay(year, day));
	return next === undefined || weekOf(next) !== weekOf(dayOf(session));
}

/** Whether the user's club has played a series of a bracket or an event today. */
function hadBigSeries(
	{ team, season: session }: Career,
	season: RunningSeason,
) {
	const day = dayOf(session);
	return projectSchedule(season, { team, fromDay: day, toDay: day }).some(
		({ competition, stage }) =>
			season.formats.find(({ id }) => id === competition)?.kind ===
				"international" ||
			season.stages.get(stageKey({ competition, stage }))?.bracket !==
				undefined,
	);
}

const hasBet = ({ options }: Situation) =>
	options.some(({ later }) => later && "bet" in later);

const situationsOf = ({ dilemmas = [] }: CareerSetup) => dilemmas;

/** What its text tells: what made it come, as it is today. */
function figuresOf(
	{ when }: Situation,
	event: ClubEvent,
	{ wages, wageCap }: ClubNow,
): DilemmaFigures | undefined {
	if (event.kind === "objectiveMet")
		return { place: event.placement, asked: event.asked.target };
	return when.all.includes("wagesOverCap") ? { wages, wageCap } : undefined;
}

/** What the pick reads of the career today; `null` for a user without a club. */
function inputOf(
	{ setup, career }: { setup: CareerSetup; career: Career },
	/** Whether the user stands before their next series (P6). */
	beforeSeries: boolean,
): DilemmaInput | null {
	const { dilemmas, season: session, market } = career;
	const odds = situationsOf(setup).some(hasBet)
		? oddsOf({ setup, career })
		: {};
	const club = clubNow(career, odds);
	if (!session.season || !club) return null;
	const events = dilemmas.events.filter((event) => isRecent(event, club.day));
	return {
		seed: session.season.seed,
		club,
		events,
		past: dilemmas.past,
		open: dilemmas.open !== null,
		reserved: reservedOf(dilemmas, club.id),
		promises: dilemmas.promises.map(({ on }) => on.kind),
		requests: market.requests.flatMap(({ player, status }) =>
			status === "open" ? [player] : [],
		),
		outOfRounds: events
			.flatMap(({ about = [] }) => about)
			.filter((person) => !hasRounds(career, person)),
		// The market's deadlines come with its passes (#2091).
		reachable: beforeSeries ? ["secondSeries", "nextSeries"] : ["secondSeries"],
	};
}

/** What was picked as it is asked today, with the next text of its three. */
function questionOf(
	career: Career,
	{ year }: RunningSeason,
	club: ClubNow,
	{ situation, event, options }: PickedDilemma,
) {
	const { id } = situation;
	const told = career.dilemmas.texts[id];
	const figures = figuresOf(situation, event, club);
	const objective = options.some(needsObjective)
		? nextObjective(career)?.id
		: undefined;
	return {
		id: `dilemma-${year}-${dayOf(career.season)}-${club.id}`,
		situation: id,
		about: event.about ?? [],
		text: told === undefined ? 0 : (told + 1) % TEXTS,
		...(figures && { figures }),
		...(objective !== undefined && { objective }),
		options,
	};
}

/** Opens the question that today brings, if any, and forgets what is old. */
export const ask =
	(setup: CareerSetup, beforeSeries = false): Step =>
	(career) => {
		const { dilemmas, season: session } = career;
		const { season } = session;
		const input = inputOf({ setup, career }, beforeSeries);
		if (!season || !input) return unchanged(career);
		const { club, events } = input;
		const picked = pickDilemma(situationsOf(setup), input);
		if (!picked)
			return unchanged(
				events.length < dilemmas.events.length
					? withState(career, { events })
					: career,
			);
		const { id, family, pattern } = picked.situation;
		const question = questionOf(career, season, club, picked);
		return {
			career: withState(career, {
				events,
				open: { ...question, begun: false },
				past: [
					...dilemmas.past,
					{
						...{ id: question.id, situation: id, family },
						...{ season: season.year, day: club.day },
						...(pattern && { pattern }),
					},
				],
				texts: { ...dilemmas.texts, [id]: question.text },
			}),
			facts: [
				{
					type: "dilemma.opened",
					...question,
					team: club.id,
					day: dayOf(session),
				},
			],
		};
	};

/** The pass of a day that closes: each week's last, or that of a big series. */
export const pass =
	(setup: CareerSetup, before: Career): Step =>
	(career) => {
		const { season } = career.season;
		return season &&
			career.dilemmas.events.length &&
			closesDay(before, career) &&
			(endsWeek(career, season) || hadBigSeries(career, season))
			? // Only that series stops them: the end of a week alone does not.
				ask(setup, before.season.season?.pending !== undefined)(career)
			: unchanged(career);
	};
