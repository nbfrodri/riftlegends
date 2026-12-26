import type { SeasonOverview } from "./season";

// The places at an event that the result of an earlier one gives to two
// leagues (plan 12): the MSI's, at Worlds.

/** The extra places of the season once won, or nothing before that. */
export function wonPlaces({ competitions }: SeasonOverview) {
	for (const { id, extraPlaces } of competitions)
		if (extraPlaces)
			return {
				event: id,
				...extraPlaces,
				/** Whether one is for the user's league. */
				mine: extraPlaces.leagues.some(({ mine }) => mine),
			};
	return undefined;
}

export type WonPlaces = NonNullable<ReturnType<typeof wonPlaces>>;
