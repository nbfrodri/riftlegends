import { isSavedCareerState } from "@rift-legends/contracts";
import { nextSlot } from "../competition/season-views";
import type { CareerSeason } from "./saved-season";
import { readState } from "./state-json";

type WithSeason = { readonly season: CareerSeason };

/**
 * The season day a career is at, the one its season overview shows: the day
 * of the next series to play. None before the career or after its last day.
 */
export const dayReached = ({ career }: { career?: WithSeason }) => {
	const season = career?.season.season;
	return season && nextSlot(season)?.day;
};

/**
 * Exports and pre-v5 projections have no cached day. The saved season
 * retains everything nextSlot reads, even without content and records.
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
