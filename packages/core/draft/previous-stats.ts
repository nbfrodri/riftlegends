import type { SeasonStats, StatLeaders } from "@rift-legends/contracts";
import {
	type LeadersFilter,
	previousLeaders,
	previousStats,
} from "../stats/lines";
import type { SeriesState } from "./series";

// Outside a career, the stats screens only have the previous season, from the
// packaged real content (plan 42, E6 and R12).

const previousSeason = ({ library }: SeriesState) =>
	library.real?.().previousSeason;

/** The `content.previousStats` query: the lines of `players`. */
export const viewPreviousStats = (
	state: SeriesState,
	{ players }: { players: readonly string[] },
): SeasonStats => previousStats(previousSeason(state), players);

/** The `content.previousLeaders` query. */
export const viewPreviousLeaders = (
	state: SeriesState,
	filter: LeadersFilter,
): StatLeaders => previousLeaders(previousSeason(state), filter);
