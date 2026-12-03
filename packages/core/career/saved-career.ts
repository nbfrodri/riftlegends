import type { SeasonContent } from "../competition/handlers";
import {
	type Career,
	type CareerSetup,
	type CareerState,
	seasonOf,
} from "./career";
import {
	keepSeason,
	readKeptSeason,
	type SavedSeason,
	type SeriesRow,
} from "./saved-season";
import { readState, writeState } from "./state-json";

// How a career is saved and read back (plan 13, #729): one JSON state with its
// season, one row per series record (#727) and its content copy, written once
// when the career is created. Only the host's setup is not saved: the career
// read back takes the setup of the core that reads it.

/** What a career's file gives back to read the career. */
export interface SavedCareer {
	/** The content copy, as `careerContent` wrote it. */
	readonly content: string;
	readonly state: string;
	readonly series: Iterable<SeriesRow>;
}

const careerOf = ({ career }: CareerState): Career => {
	if (!career) throw new Error("There is no career to save");
	return career;
};

/**
 * The career's content copy in the state's JSON, which keeps the order of
 * keys: the core walks some content objects in that order.
 */
export const careerContent = (state: CareerState): string =>
	writeState(careerOf(state).content);

/** Saves the career; with the state of the last save, only its new series rows. */
export function saveCareer(
	state: CareerState,
	previous?: CareerState,
): SavedSeason {
	const { id, team, versions, set, objectives, verdicts, season } =
		careerOf(state);
	const { kept, series } = keepSeason(season, previous?.career?.season);
	return {
		state: writeState({
			id,
			team,
			versions,
			set,
			objectives,
			verdicts,
			season: kept,
		}),
		series,
	};
}

/** Reads a saved career with its own content, on the setup of this core. */
export function readCareer(
	setup: CareerSetup,
	saved: SavedCareer,
): CareerState {
	const content = readState(saved.content) as SeasonContent;
	const { season, ...career } = readState(saved.state) as Omit<
		Career,
		"content" | "season"
	> & { season: unknown };
	return {
		setup,
		career: {
			...career,
			content,
			season: {
				...seasonOf(career.set, content),
				...readKeptSeason(season, saved.series, content),
			},
		},
	};
}
