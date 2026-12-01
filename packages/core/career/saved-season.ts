import type {
	RunningSeason,
	SeasonContent,
	SeasonSession,
} from "../competition/handlers";
import type { SeriesRecord } from "../competition/season-records";
import type { SeriesState } from "../draft/series";
import { readState, writeState } from "./state-json";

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

/** Saves `state`; with the state of the last save, only its new records. */
export function saveSeason(
	state: CareerSeason,
	previous?: CareerSeason,
): SavedSeason {
	const { season, human, dayLog } = state;
	const kept: Record<string, unknown> = {};
	if ("season" in state)
		kept.season = season && {
			...season,
			content: null,
			// The records are rows of their own; the state keeps their order.
			records: [...season.records.keys()],
		};
	if ("human" in state)
		kept.human = human && { ...human, state: withoutContent(human.state) };
	if ("dayLog" in state)
		kept.dayLog = dayLog && {
			...dayLog,
			// A day log starts from the season's records: it keeps only its own.
			log: {
				...dayLog.log,
				records: new Map(newRecords(dayLog.log.records, season?.records)),
			},
		};
	return {
		state: writeState(kept),
		series: season
			? newRecords(season.records, previous?.season?.records).map(
					([id, record]) => ({ id, record: writeState(record) }),
				)
			: [],
	};
}

type Saved<T> = T extends RunningSeason
	? Omit<T, "content" | "records"> & { records: string[] }
	: T;

/** Reads a saved season with the career's own content. */
export function readSeason(
	saved: { readonly state: string; readonly series: Iterable<SeriesRow> },
	content: SeasonContent,
): CareerSeason {
	const kept = readState(saved.state) as {
		[K in keyof CareerSeason]: Saved<CareerSeason[K]>;
	};
	const rows = new Map(
		[...saved.series].map(({ id, record }) => [id, record] as const),
	);
	const read: { -readonly [K in keyof CareerSeason]: CareerSeason[K] } = {};
	if ("season" in kept) {
		const { season } = kept;
		read.season = season && {
			...season,
			content,
			records: new Map(
				season.records.map((id) => {
					const row = rows.get(id);
					if (row === undefined)
						throw new Error(`The series record ${id} is missing`);
					return [id, readState(row) as SeriesRecord];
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
