import type { ErrorCode, OpenDilemma as View } from "@rift-legends/contracts";
import { projectSchedule } from "../../competition/season-views";
import type { Emitted, Outcome } from "../../server/dispatcher";
import { reject } from "../../server/reject";
import type { Career, CareerState } from "../career";
import { withObjectiveChanges } from "../club-objectives";
import { withMarketFacts } from "../market-deals";
import { dayOf } from "../waiting";
import { clubNow } from "./club-now";
import { needsObjective, type OfferedOption, overLimit } from "./offer";
import { type OpenDilemma, withAnswer, withState } from "./state";

// The open decision as the user reads it and what their answer does (plan 55,
// R1 to R7; #2087).

type Blocked = NonNullable<View["options"][number]["blocked"]>;

const REFUSALS: Readonly<Record<Blocked, ErrorCode>> = {
	transfers: "over-budget",
	leagueCap: "over-wage-cap",
	objective: "wrong-action",
};

/** Why `option` can no longer be chosen, if so (R5). */
function blockedBy(
	career: Career,
	{ objective }: OpenDilemma,
	option: OfferedOption,
): Blocked | undefined {
	// A verdict already given is never judged by another objective.
	if (
		needsObjective(option) &&
		(objective === undefined ||
			career.verdicts.some((verdict) => verdict.objective === objective))
	)
		return "objective";
	const club = clubNow(career);
	return club ? overLimit(option.effects, club) : undefined;
}

/** The facts of what `option` moves today, with the figures it opened with. */
const effectsOf = (
	{ id: dilemma, objective }: OpenDilemma,
	{ effects }: OfferedOption,
	{ team, season }: { readonly team: string; readonly season: number },
): Emitted[] =>
	effects.map((effect) =>
		effect.kind === "target"
			? {
					type: "career.objectiveChanged",
					...{ team, season, objective, target: effect.target, dilemma },
				}
			: {
					type: "finance.adjusted",
					team,
					season: effect.season === "next" ? season + 1 : season,
					kind: effect.kind,
					amount: effect.amount,
					dilemma,
				},
	);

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
	const club = { team: career.team, season: season.year };
	const facts = effectsOf(open, option, club);
	const day = dayOf(career.season);
	const moved = withObjectiveChanges(
		withMarketFacts({ career, season, day }, facts),
		facts,
	);
	const dilemmas = withAnswer(career.dilemmas, open, option, club);
	return {
		ok: true,
		state: { ...state, career: { ...moved, dilemmas } },
		facts: [answered, ...facts],
	};
}

/**
 * The last day before the user's second series since it opened, once the
 * calendar has it (plan 56, E4).
 */
function lastDay({ team, season: { season } }: Career, { begun }: OpenDilemma) {
	if (!season) return null;
	const ahead = projectSchedule(season, { team }).filter(
		({ id, status }) => status !== "played" && id !== season.pending,
	);
	const ends = ahead[begun ? 0 : 1];
	return ends ? ends.day - 1 : null;
}

/** The `career.dilemma` query. */
export function dilemmaView({ setup, career }: CareerState): View | null {
	const open = career?.dilemmas.open;
	const row = setup.dilemmas?.find(({ id }) => id === open?.situation);
	if (!career || !open || !row) return null;
	const { begun: _, about, options, ...question } = open;
	return {
		...question,
		about: [...about],
		team: career.team,
		asker: row.asker,
		until: row.until,
		day: lastDay(career, open),
		options: options.map((option) => {
			const blocked = blockedBy(career, open, option);
			return { ...option, ...(blocked && { blocked }) };
		}) as View["options"],
	};
}
