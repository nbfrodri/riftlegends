import type { ContentSet } from "@rift-legends/contracts";
import {
	type RealClubYears,
	realClubYears,
} from "@rift-legends/contracts/real-club-years";
import clubYears from "./real/club-years.json";

let loaded: RealClubYears | undefined;

/** Since when the people of a set were at their clubs (plan 17, #2052). */
export function clubYearsOf(set: ContentSet): RealClubYears {
	if (set === "fictional") return [];
	loaded ??= realClubYears.parse(clubYears);
	return loaded;
}
