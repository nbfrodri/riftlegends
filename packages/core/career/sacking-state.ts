import type { Career } from "./career";
import type { SeasonResult } from "./sacking";

/** The verdicts of the season in play so far, or `null` before the first. */
export function currentSeason({
	season,
	verdicts,
}: Pick<Career, "season" | "verdicts">): SeasonResult | null {
	if (!season.season || verdicts.length === 0) return null;
	return {
		season: season.season.year,
		objectives: verdicts.map(({ objective, met }) => ({ id: objective, met })),
	};
}
