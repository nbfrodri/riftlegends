import {
	isSavedCareerState,
	type SavedSearches,
} from "@rift-legends/contracts";
import type { CareerSeason } from "./saved-season";
import { idleOn, nextDay } from "./season-days";
import { readState } from "./state-json";

type WithSeason = {
	readonly season: CareerSeason;
	readonly searches?: SavedSearches;
};

/**
 * The season day a career is at, the one its season overview shows: the one it
 * is idle on or that of its next series. None before the career or after its
 * last day.
 */
export function dayReached({ career }: { career?: WithSeason }) {
	if (!career) return undefined;
	const next = nextDay(career.season, career.searches);
	return idleOn(career.season, next) ?? next;
}

/**
 * Exports and pre-v5 projections have no cached day. The saved season
 * retains everything `dayReached` reads, even without content and records.
 * The host still validates the full save on load.
 */
export function savedDayReached(json: string) {
	try {
		const saved = readState(json);
		if (!isSavedCareerState(saved)) return undefined;
		// The stage graph and calendar are opaque to the save schema.
		const day = dayReached({ career: saved as unknown as WithSeason });
		return Number.isSafeInteger(day) ? day : undefined;
	} catch {
		// The store also accepts opaque states that are not saved careers.
		return undefined;
	}
}
