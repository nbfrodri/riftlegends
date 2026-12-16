import type { Career } from "./career";
import type { SeasonResult } from "./sacking";

/**
 * The verdicts of the season in play so far, or `null` before the first. A
 * missed objective inherited with the club (C7) is left out: it takes no
 * trust; met, it counts as any other.
 */
export function currentSeason({
	season,
	objectives,
	verdicts,
}: Pick<Career, "season" | "objectives" | "verdicts">): SeasonResult | null {
	if (!season.season || verdicts.length === 0) return null;
	const inherited = new Set(
		objectives.flatMap((objective) =>
			"inherited" in objective && objective.inherited ? [objective.id] : [],
		),
	);
	return {
		season: season.season.year,
		objectives: verdicts
			.filter(({ objective, met }) => met || !inherited.has(objective))
			.map(({ objective, met }) => ({ id: objective, met })),
	};
}
