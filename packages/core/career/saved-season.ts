import type { SeasonContent, SeasonSession } from "../competition/handlers";
import { readState, writeState } from "./state-json";

/** What a career keeps of a season session. */
export type CareerSeason = Pick<SeasonSession, "season" | "human" | "dayLog">;

export interface SeriesRow {
	readonly id: string;
	readonly record: string;
}

export interface SavedSeason {
	readonly state: string;
	readonly series: readonly SeriesRow[];
}

export const saveSeason = (
	state: CareerSeason,
	_previous?: CareerSeason,
): SavedSeason => ({ state: writeState(state), series: [] });

export const readSeason = (
	saved: { readonly state: string; readonly series: Iterable<SeriesRow> },
	_content: SeasonContent,
): CareerSeason => readState(saved.state) as CareerSeason;
