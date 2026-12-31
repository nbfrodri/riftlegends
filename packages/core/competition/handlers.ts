import {
	competitionCommands,
	competitionQueries,
	type StaffPositions,
} from "@rift-legends/contracts";
import { type RosterView, viewDatabase } from "../draft/database";
import { viewOptions } from "../draft/options";
import {
	initialSeries,
	type LoadedContent,
	type SeriesState,
} from "../draft/series";
import {
	createDispatcher,
	type Emitted,
	type Outcome,
	QueryRejection,
} from "../server/dispatcher";
import { reject } from "../server/reject";
import { buildCalendar, type CalendarStage } from "./calendar";
import type { PairValues } from "./chemistry";
import { drawView } from "./draw-view";
import { exhibitionSeason } from "./exhibition";
import { pickRecords } from "./pick-records";
import type { StageOutcome } from "./qualification";
import { buildStageGraph } from "./season";
import { playDay } from "./season-day";
import {
	humanMatch,
	humanSeriesCommands,
	humanSeriesQueries,
	humanSummary,
	playSeries,
	simulateSeries,
} from "./season-human";
import { seasonOverview } from "./season-overview";
import type { DayLog, Slot, SlotSeries } from "./season-play";
import {
	type SeriesRecord,
	seriesMatch,
	seriesSummary,
} from "./season-records";
import type { StageProgress } from "./season-stages";
import { updateStages } from "./season-update";
import {
	bracketView,
	destinationsView,
	projectSchedule,
	standingsView,
} from "./season-views";
import type { StageGraph } from "./stage-model";
import { raceView } from "./stage-race";
import { teamProfile } from "./team-profile";
import { presetSlots, tournamentSeason } from "./tournament";

export type Command<K> = Extract<
	ReturnType<typeof competitionCommands.schema.parse>,
	{ kind: K }
>["payload"];
export type ScheduleQuery = Extract<
	ReturnType<typeof competitionQueries.schema.parse>,
	{ kind: "competition.schedule" }
>["params"];

/** After a move, the full lists including who has no club: `content` and
 * `match` only have those with one. */
interface MovedRoster extends RosterView {
	/** Untouched player preferences and chemistry for historical lineups. */
	readonly original: LoadedContent;
}

export interface SeasonContent extends LoadedContent {
	readonly version: number;
	readonly roster?: MovedRoster;
	/** Rebuilt from the copy, closed years and this year's records. */
	readonly pairs?: PairValues;
}

export interface RunningSeason {
	/** Only closed years need a checkpoint. Their series are no longer in memory. */
	readonly previousPairs?: PairValues;
	/** After the first transfer with growth, new pairs start at zero. */
	readonly newPairs?: boolean;
	readonly year: number;
	readonly seed: number;
	readonly graph: StageGraph;
	readonly content: SeasonContent;
	readonly calendar: readonly CalendarStage[];
	readonly stages: ReadonlyMap<string, StageProgress>;
	readonly outcomes: ReadonlyMap<string, StageOutcome>;
	readonly qualifications: ReadonlyMap<string, Emitted>;
	readonly playedDays: ReadonlyMap<string, number>;
	/** The last day without series a career rested on (plan 17, W6). */
	readonly reached?: number | undefined;
	/** Every series played, by the id of its slot. */
	readonly records: ReadonlyMap<string, SeriesRecord>;
	readonly formats: Command<"season.create">["competitions"];
	/** The team the user manages, if any. */
	readonly humanTeam?: string | undefined;
	/** Schedule id of the user's series that waits to be played. */
	readonly pending?: string | undefined;
}

export interface SeasonSession {
	readonly loadContent: () => Iterable<SeasonContent>;
	/**
	 * A quick-draft state with no series: the content sets that
	 * `series.options`, `content.database` and `draft.champion` read.
	 */
	readonly browse: SeriesState;
	readonly season?: RunningSeason;
	/** The user's series in play, with the draft state it runs on. */
	readonly human?: HumanSeries;
	/** A day played in batches that has not closed yet. */
	readonly dayLog?: { readonly day: number; readonly log: DayLog };
}

interface HumanSeries {
	/** In a career, the user's posts when the series started. */
	readonly staffPositions?: StaffPositions;
	/** The assistant was on a search then: no advice, but the post is theirs. */
	readonly assistantAway?: boolean;
	readonly slot: Slot;
	readonly series: SlotSeries;
	readonly state: SeriesState;
	/** Every fact of the series so far, to record it like the AI's. */
	readonly facts: readonly Emitted[];
}

export const seasonStateWith = (
	loadContent: SeasonSession["loadContent"],
	browse: SeriesState = initialSeries,
): SeasonSession => ({ loadContent, browse });

export function createSeason(
	state: SeasonSession,
	payload: Command<"season.create">,
): Outcome<SeasonSession> {
	const running = state.season;
	if (
		running &&
		(payload.year <= running.year ||
			running.outcomes.size !== running.graph.nodes.size)
	)
		return reject("format-locked");
	const snapshot: typeof payload = structuredClone(payload);
	const { competitions: formats, teams, year, seed, humanTeam } = snapshot;
	if (humanTeam !== undefined && !teams.some(({ id }) => id === humanTeam))
		return reject("invalid-format", { path: "humanTeam" });
	const built = buildStageGraph(formats, teams);
	if (!built.ok) return built;
	// Qualification by points needs scoring rules, which the format cannot declare.
	const pointsFormat = formats.findIndex((format) =>
		format.slots?.some(({ rule }) => rule === "points"),
	);
	if (pointsFormat >= 0)
		return reject("invalid-format", {
			path: `competitions.${pointsFormat}.slots`,
		});
	const { graph } = built;
	const calendar = buildCalendar(graph, { year, seed });
	if (!calendar.ok) return calendar;
	let content: SeasonContent | undefined;
	for (const set of state.loadContent()) {
		const ids = new Set(set.match.teams.map(({ id }) => id));
		if (!teams.every(({ id }) => ids.has(id))) continue;
		content = set;
		break;
	}
	if (!content) return reject("invalid-format", { path: "teams" });
	const facts: Emitted[] = [
		{
			type: "season.created",
			...snapshot,
			contentVersion: String(content.version),
		},
	];
	const started = updateStages(
		{
			year,
			seed,
			graph,
			content,
			formats: structuredClone(formats),
			calendar: calendar.stages,
			stages: new Map(),
			outcomes: new Map(),
			qualifications: new Map(),
			playedDays: new Map(),
			records: new Map(),
			humanTeam,
		},
		new Map(),
		facts,
	);
	return started.ok
		? { ok: true, state: { ...state, season: started.season }, facts }
		: started;
}

/** A tournament replaces a finished season only; a running one is locked. */
function createTournament(
	state: SeasonSession,
	payload: Command<"tournament.create">,
): Outcome<SeasonSession> {
	const { season, loadContent, browse } = state;
	if (season && season.outcomes.size !== season.graph.nodes.size)
		return reject("format-locked");
	const built = tournamentSeason(payload, loadContent);
	// A new session state: nothing of the finished season carries over.
	return built.ok ? createSeason({ loadContent, browse }, built.season) : built;
}

export const seasonDispatcher = createDispatcher<SeasonSession>()(
	{ commands: competitionCommands, queries: competitionQueries },
	{
		commands: {
			"season.create": createSeason,
			"season.playDay": playDay,
			"season.playSeries": playSeries,
			"season.simulateSeries": simulateSeries,
			"tournament.create": createTournament,
			...humanSeriesCommands,
		},
		queries: {
			"competition.standings": standingsView,
			"competition.destinations": destinationsView,
			"competition.race": raceView,
			"competition.bracket": bracketView,
			"competition.draw": drawView,
			"competition.schedule": (state, params: ScheduleQuery) =>
				state.season ? projectSchedule(state.season, params) : [],
			"season.overview": (state) => seasonOverview(state.season),
			"season.exhibition": (
				_state,
				params: Parameters<typeof exhibitionSeason>[0],
			) => exhibitionSeason(params),
			...humanSeriesQueries,
			"team.profile": teamProfile,
			"tournament.preset": (state, { preset }) => {
				const slots = presetSlots(preset, state.loadContent);
				return slots.ok ? slots.view : new QueryRejection(slots.error);
			},
			"tournament.check": ({ loadContent, browse }, payload) => {
				const outcome = createTournament({ loadContent, browse }, payload);
				return { error: outcome.ok ? null : outcome.error };
			},
			"series.summary": humanSummary,
			"match.view": humanMatch,
			"season.seriesSummary": seriesSummary,
			"season.matchView": seriesMatch,
			"competition.pickRecords": pickRecords,
			"competition.qualified": (
				state,
				{ competition }: { competition: string },
			) =>
				[...(state.season?.qualifications.values() ?? [])].filter(
					({ to }) => to === competition,
				),
			"series.options": (state, params) =>
				viewOptions(
					state.browse,
					params,
					state.season?.content.roster?.players,
				),
			"content.database": (state, params) =>
				viewDatabase(state.browse, params, state.season?.content.roster),
		},
	},
);
