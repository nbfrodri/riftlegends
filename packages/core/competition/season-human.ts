import {
	type ContentSet,
	type draftCommandSchemas,
	HUMAN_SERIES_COMMANDS,
	type QueryParams,
} from "@rift-legends/contracts";
import { viewAdvice } from "../draft/advice";
import { aiTurn } from "../draft/ai-turn";
import { viewChampion } from "../draft/champion-card";
import { viewPlan } from "../draft/match-plan";
import { viewPreview } from "../draft/match-preview";
import { viewMatch } from "../draft/match-view";
import { type SeriesState, seriesCommands } from "../draft/series";
import { viewSummary } from "../draft/summary";
import { viewDraft } from "../draft/view";
import {
	type CommandHandler,
	type Emitted,
	type Outcome,
	QueryRejection,
} from "../server/dispatcher";
import { reject } from "../server/reject";
import type { SeasonSession } from "./handlers";
import { closeDay, openDayLog, recordSeries, slotSeries } from "./season-play";
import {
	seriesResult,
	simulateSeasonSeries,
	startSeasonSeries,
} from "./season-series";
import { slotById } from "./season-views";

/** Whether the user's series is on, so the draft flow can go on with it. */
const isHumanSeriesOn = ({ human }: SeasonSession) =>
	human !== undefined && human.state.phase !== "over";

/** The pending series of the user, or why there is none to play. */
function pendingSeries(state: SeasonSession, id: string) {
	const { season } = state;
	if (!season) return reject("wrong-action", { expected: "season.create" });
	if (isHumanSeriesOn(state))
		return reject("wrong-action", { expected: "draft" });
	if (id !== season.pending) return reject("unknown-series", { series: id });
	const slot = slotById(season, id);
	const series = slot && slotSeries(season, slot);
	if (!slot || !series) return reject("unknown-series", { series: id });
	return { ok: true as const, season, slot, series };
}

/** `series.start` of the user's series: the pending one of the day. */
export function playSeries(
	state: SeasonSession,
	{ series: id, timer }: { series: string; timer: boolean },
): Outcome<SeasonSession> {
	const pending = pendingSeries(state, id);
	if (!pending.ok) return pending;
	const { season, slot, series } = pending;
	const started = startSeasonSeries(
		season.content,
		series.fixture,
		series.seed,
		{
			fearless: series.fearless,
			human: season.humanTeam,
			timer,
			stage: series.seriesStage,
		},
	);
	if (!started.ok) return started;
	return {
		ok: true,
		state: {
			...state,
			human: { slot, series, state: started.state, facts: started.facts },
		},
		facts: started.facts,
	};
}

/**
 * «Simular» (plan 32, E5): the user's pending series is played and recorded as
 * an AI series, the coach of each team on its side, and the day closes.
 */
export function simulateSeries(
	state: SeasonSession,
	{ series: id }: { series: string },
): Outcome<SeasonSession> {
	const pending = pendingSeries(state, id);
	if (!pending.ok) return pending;
	const { season, slot, series } = pending;
	const played = simulateSeasonSeries(
		season.content,
		series.fixture,
		series.seed,
		series.fearless,
		series.seriesStage,
	);
	if (!played.ok) return played;
	const log = openDayLog(season);
	recordSeries(season.content, log, slot, series, played);
	const closed = closeDay(season, log, slot.day);
	if (!closed.ok) return closed;
	return {
		ok: true,
		state: { ...state, season: { ...closed.season, pending: undefined } },
		facts: log.facts,
	};
}

/** One command of the draft flow on the user's series; records it when it ends. */
const humanStep =
	(kind: string): CommandHandler<SeasonSession> =>
	(state, payload) => {
		const { human, season } = state;
		if (!human || !season || !isHumanSeriesOn(state))
			return reject("wrong-action", { expected: "season.playSeries" });
		const handler: CommandHandler<SeriesState> =
			kind === "draft.ai"
				? (aiTurn as CommandHandler<SeriesState>)
				: (seriesCommands[
						kind as keyof typeof seriesCommands
					] as CommandHandler<SeriesState>);
		const step = handler(human.state, payload);
		if (!step.ok) return step;
		const facts: Emitted[] = [...human.facts, ...step.facts];
		if (step.state.phase !== "over")
			return {
				ok: true,
				state: { ...state, human: { ...human, state: step.state, facts } },
				facts: step.facts,
			};
		const log = openDayLog(season);
		const played = {
			facts,
			timeline: { matches: step.state.matches, maps: step.state.maps },
			...seriesResult(human.series.fixture, step.state, facts),
		};
		recordSeries(season.content, log, human.slot, human.series, played);
		const closed = closeDay(season, log, human.slot.day);
		if (!closed.ok) return closed;
		// The series facts were already sent; only the record and the stages are new.
		return {
			ok: true,
			state: {
				...state,
				season: { ...closed.season, pending: undefined },
				human: { ...human, state: step.state, facts },
			},
			facts: [...step.facts, ...log.facts.slice(facts.length)],
		};
	};

/** The draft commands after `series.start`, as `HUMAN_SERIES_COMMANDS` lists them. */
type HumanSeriesKind = Exclude<
	keyof typeof draftCommandSchemas,
	"series.start"
>;

export const humanSeriesCommands = Object.fromEntries(
	HUMAN_SERIES_COMMANDS.map((kind) => [kind, humanStep(kind)]),
) as Record<HumanSeriesKind, CommandHandler<SeasonSession>>;

const idle = () =>
	new QueryRejection({
		code: "wrong-action",
		params: { expected: "season.playSeries" },
	});

export const humanSeriesQueries = {
	"draft.view": (
		state: SeasonSession,
		params: { team?: string | undefined },
	) => {
		const { human } = state;
		if (!human) return null;
		const view = viewDraft(human.state, params);
		const { staffPositions, assistantAway } = human;
		if (!view || !staffPositions) return view;
		if (assistantAway) return { ...view, assistant: "searching" as const };
		const assistant = staffPositions.assistantCoach ? "ready" : "none";
		return { ...view, assistant } as const;
	},
	// The card reads the content of the user's series; with no series, the
	// content sets the season's screens browse.
	"draft.champion": (
		state: SeasonSession,
		params: { champion: string; content?: ContentSet | undefined },
	) =>
		state.human
			? viewChampion(state.human.state, { champion: params.champion })
			: viewChampion(state.browse, params),
	"draft.advice": (state: SeasonSession) =>
		state.human ? viewAdvice(state.human.state) : idle(),
	"match.preview": (
		state: SeasonSession,
		{ series, strategy }: QueryParams<"match.preview">,
	) => {
		const { human } = state;
		// Asked by its id, a series is still to start or is the one in play.
		const inPlay =
			!series || (isHumanSeriesOn(state) && human?.slot.id === series);
		if (inPlay) return human ? viewPreview(human.state, { strategy }) : idle();
		const start = playSeries(state, { series, timer: false });
		return start.ok && start.state.human
			? viewPreview(start.state.human.state)
			: idle();
	},
	"match.plan": (state: SeasonSession) =>
		state.human ? viewPlan(state.human.state) : idle(),
	"season.seriesInPlay": (state: SeasonSession) =>
		state.human && isHumanSeriesOn(state)
			? { series: state.human.slot.id, facts: state.human.facts }
			: null,
};

export const humanSummary = (state: SeasonSession) =>
	state.human ? viewSummary(state.human.state) : idle();

export const humanMatch = (state: SeasonSession, params: { game: number }) =>
	state.human ? viewMatch(state.human.state, params) : idle();
