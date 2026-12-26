import type {
	RunningSeason,
	SeasonContent,
	SeasonSession,
} from "../competition/handlers";
import type { SeriesRecord } from "../competition/season-records";
import type { SeriesState } from "../draft/series";
import {
	readState,
	StateJson,
	writeFields,
	writeRows,
	writeState,
} from "./state-json";

// How a career saves its season (plan 13, P5): one JSON state plus one row per
// series record, which a save writes only when the series is played (#727).
// Neither holds the content: the career reads its own copy back in.

/** What a career keeps of a season session. */
export type CareerSeason = Pick<SeasonSession, "season" | "human" | "dayLog">;

export interface SeriesRow {
	readonly id: string;
	/** The record in the JSON of `writeState`. */
	readonly record: string;
}

export interface SavedSeason {
	readonly state: string;
	/** The records that are new or changed since the previous save. */
	readonly series: readonly SeriesRow[];
	/**
	 * The year of the season this save closed, when it opens the next one: the
	 * rows already saved are that season's, and the new season repeats their
	 * ids (plan 13, «Ids de serie sin año»; #1429).
	 */
	readonly closedSeason?: number;
}

/** Records of `next` that `before` does not hold as they are. */
const newRecords = (
	next: ReadonlyMap<string, SeriesRecord>,
	before: ReadonlyMap<string, SeriesRecord> | undefined,
) => [...next].filter(([id, record]) => before?.get(id) !== record);

/** A series state without its content, which `withContent` puts back. */
const withoutContent = (state: SeriesState) => ({
	...state,
	content: null,
	match: null,
	library: null,
});

/** The library `draftStateWith` gives the user's series. */
const withContent = (
	state: SeriesState,
	{ content, match }: SeasonContent,
) => ({
	...state,
	content,
	match,
	library: { fictional: () => ({ content, match }) },
});

/** The year of `previous`'s season when `state` plays a later one. */
function closedSeason(state: CareerSeason, previous?: CareerSeason) {
	const before = previous?.season?.year;
	const now = state.season?.year;
	return before !== undefined && now !== undefined && now > before
		? { closedSeason: before }
		: {};
}

// updateStages replaces each changed stage and shares completed ones with
// outcomes. The calendar and the user's series are also replaced on change.
// Never cache the mutable day log. Weak keys let old snapshots be collected.
const encoded = new WeakMap<object, StateJson>();
function unchanged(value: object, prepare: () => unknown = () => value) {
	const found = encoded.get(value);
	if (found !== undefined) return found;
	const json = new StateJson(writeState(prepare()));
	encoded.set(value, json);
	return json;
}

function runningState(season: RunningSeason) {
	return new StateJson(
		writeFields({
			...season,
			content: null,
			// The records are rows of their own; the state keeps their order.
			records: [...season.records.keys()],
			graph: unchanged(season.graph),
			formats: unchanged(season.formats),
			calendar: unchanged(season.calendar),
			stages: writeRows(season.stages, unchanged),
			outcomes: writeRows(season.outcomes, unchanged),
		}),
	);
}

/** Saves `state`; with the state of the last save, only its new records. */
export function saveSeason(
	state: CareerSeason,
	previous?: CareerSeason,
): SavedSeason {
	const { season, human, dayLog } = state;
	const kept: Record<string, unknown> = {};
	if ("season" in state) kept.season = season && runningState(season);
	if ("human" in state)
		kept.human =
			human &&
			unchanged(human, () => ({
				...human,
				state: withoutContent(human.state),
			}));
	if ("dayLog" in state)
		kept.dayLog = dayLog && {
			...dayLog,
			// A day log starts from the season's records: it keeps only its own.
			log: {
				...dayLog.log,
				records: new Map(newRecords(dayLog.log.records, season?.records)),
			},
		};
	const series: SeriesRow[] = season
		? newRecords(season.records, previous?.season?.records).map(
				([id, record]) => ({ id, record: writeState(record) }),
			)
		: [];
	return {
		state: writeFields(kept),
		series,
		...closedSeason(state, previous),
	};
}

type Saved<T> = T extends RunningSeason
	? Omit<T, "content" | "records"> & { records: string[] }
	: T;

/** Reads a saved season with the career's own content. */
export const readSeason = (
	saved: { readonly state: string; readonly series: Iterable<SeriesRow> },
	content: SeasonContent,
): CareerSeason =>
	readKeptSeason(readState(saved.state), readRecords(saved.series), content);

/** The series rows of a save, each record read from its JSON. */
export const readRecords = (series: Iterable<SeriesRow>) =>
	new Map(
		[...series].map(({ id, record }) => [id, readState(record)] as const),
	);

/** A series of a closed season from its row, checked when the career opened. */
export const readClosedSeries = (record: string) =>
	readState(record) as SeriesRecord;

/**
 * Reads back what `saveSeason` kept, with its series records and the content.
 * A career's file is checked before it gets here (#966).
 */
export function readKeptSeason(
	parsed: unknown,
	records: ReadonlyMap<string, unknown>,
	content: SeasonContent,
): CareerSeason {
	const kept = parsed as {
		[K in keyof CareerSeason]: Saved<CareerSeason[K]>;
	};
	const read: { -readonly [K in keyof CareerSeason]: CareerSeason[K] } = {};
	if ("season" in kept) {
		const { season } = kept;
		read.season = season && {
			...season,
			content,
			records: new Map(
				season.records.map((id) => {
					const record = records.get(id);
					if (record === undefined)
						throw new Error(`The series record ${id} is missing`);
					return [id, record as SeriesRecord];
				}),
			),
		};
	}
	if ("human" in kept) {
		const { human } = kept;
		read.human = human && {
			...human,
			state: withContent(human.state, content),
		};
	}
	if ("dayLog" in kept) {
		const { dayLog } = kept;
		read.dayLog = dayLog && {
			...dayLog,
			log: {
				...dayLog.log,
				records: new Map([
					...(read.season?.records ?? []),
					...dayLog.log.records,
				]),
			},
		};
	}
	return read;
}
