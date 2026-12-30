import type { ErrorCode, OpenDilemma as View } from "@rift-legends/contracts";
import { projectSchedule } from "../../competition/season-views";
import type { Outcome } from "../../server/dispatcher";
import { reject } from "../../server/reject";
import { userMissRisk } from "../board-view";
import type { Career, CareerState } from "../career";
import type { MarketState } from "../market-people";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import { clubNow } from "./club-now";
import { applyFacts, effectFacts, splitWindowDay } from "./effects";
import { isLate, needsObjective, type OfferedOption, overLimit } from "./offer";
import { hasRounds } from "./renewal";
import { promiseOf } from "./settle";
import type { Deadline } from "./shape";
import { forbiddenOffers, withdrawSignings } from "./signings";
import { type OpenDilemma, withAnswer, withState } from "./state";

// The open decision as the user reads it and what their answer does (plan 55,
// R1 to R7; #2087).

type Blocked = NonNullable<View["options"][number]["blocked"]>;

const REFUSALS: Readonly<Record<Blocked, ErrorCode>> = {
	transfers: "over-budget",
	leagueCap: "over-wage-cap",
	objective: "wrong-action",
	window: "window-closed",
	rounds: "negotiation-over",
};

/** Why `option` can no longer be chosen, if so (R5). */
function blockedBy(
	career: Career,
	{ objective, about }: OpenDilemma,
	option: OfferedOption,
): Blocked | undefined {
	// A verdict already given is never judged by another objective.
	if (
		needsObjective(option) &&
		(objective === undefined ||
			career.verdicts.some((verdict) => verdict.objective === objective))
	)
		return "objective";
	const [person] = about;
	if (
		option.later?.on.kind === "offerRenewal" &&
		person !== undefined &&
		!hasRounds(career, person)
	)
		return "rounds";
	const club = clubNow(career);
	if (!club) return undefined;
	return isLate(option, club) ? "window" : overLimit(option.effects, club);
}

/** What missing the objective that `option` changes can do (B3). */
function missOf(
	career: Career,
	{ effects }: OfferedOption,
): View["options"][number]["miss"] {
	const target = effects.find(({ kind }) => kind === "target");
	if (target?.kind !== "target") return undefined;
	const risk = userMissRisk(career);
	// A sacking is told even by an option that asks for less.
	return target.harder || risk === "sacking" ? risk : undefined;
}

/** The user's `dilemma.answer`. It also takes one in the middle of a day. */
export function answerDilemma(
	state: CareerState,
	{
		id,
		option: chosen,
	}: { readonly id: string; readonly option: string | null },
): Outcome<CareerState> {
	const { career } = state;
	const season = career?.season.season;
	const open = career?.dilemmas.open;
	if (!career || !season || open?.id !== id) return reject("wrong-action");
	const answered = { type: "dilemma.answered", id, option: chosen };
	if (chosen === null)
		return {
			ok: true,
			state: { ...state, career: withState(career, { open: null }) },
			facts: [answered],
		};
	const option = open.options.find((other) => other.id === chosen);
	if (!option) return reject("invalid-format", { path: "option" });
	const blocked = blockedBy(career, open, option);
	if (blocked) return reject(REFUSALS[blocked]);
	const { team } = career;
	const day = dayOf(career.season);
	const raisedUntil = splitWindowDay(career, season);
	const effects = effectFacts(option.effects, {
		...{ dilemma: id, team, season: season.year },
		...(open.objective !== undefined && { objective: open.objective }),
		...(raisedUntil !== null && { until: raisedUntil }),
	});
	const moved = applyFacts({ career, season, day }, effects);
	const promised = promiseOf({ career, season, day }, open, option);
	const dilemmas = withAnswer(moved.dilemmas, team, option, promised);
	const { career: next, facts } = withdrawSignings({
		...{ career: { ...moved, dilemmas }, season, day },
	});
	return {
		ok: true,
		state: { ...state, career: next },
		facts: [answered, ...effects, ...facts],
	};
}

/**
 * The last day before the user's series that closes it, once the calendar has
 * it (plan 56, E4): the second since it opened, or the next one.
 */
function lastDay(
	{ team, season: { season } }: Career,
	{ begun }: OpenDilemma,
	until: Deadline,
) {
	if (!season) return null;
	const ahead = projectSchedule(season, { team }).filter(
		({ id, status }) => status !== "played" && id !== season.pending,
	);
	const ends = ahead[begun || until === "nextSeries" ? 0 : 1];
	return ends ? ends.day - 1 : null;
}

/** Until when the promise of `option` lasts and which offers it takes back. */
function wordOf(state: MarketState, open: OpenDilemma, option: OfferedOption) {
	const { career, season } = state;
	const promised = promiseOf(state, open, option);
	if (promised?.until === undefined) return {};
	const promises = [...career.dilemmas.promises, promised];
	const given = { ...state, career: withState(career, { promises }) };
	const withdraws = forbiddenOffers(given).length;
	return {
		closes: promised.until - calendarDay(season.year, 0),
		...(withdraws > 0 && { withdraws }),
	};
}

/** The `career.dilemma` query. */
export function dilemmaView({ setup, career }: CareerState): View | null {
	const open = career?.dilemmas.open;
	const row = setup.dilemmas?.find(({ id }) => id === open?.situation);
	const season = career?.season.season;
	if (!career || !season || !open || !row) return null;
	const { begun, about, options, ...question } = open;
	const state = { career, season, day: dayOf(career.season) };
	return {
		...question,
		about: [...about],
		team: career.team,
		asker: row.asker,
		until: begun && row.until === "secondSeries" ? "nextSeries" : row.until,
		day: lastDay(career, open, row.until),
		options: options.map((option) => {
			const blocked = blockedBy(career, open, option);
			const miss = missOf(career, option);
			return {
				...option,
				...(blocked && { blocked }),
				...(miss && { miss }),
				...wordOf(state, open, option),
			};
		}) as View["options"],
	};
}
