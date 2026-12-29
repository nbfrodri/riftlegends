import type { RunningSeason } from "../../competition/handlers";
import type { Emitted } from "../../server/dispatcher";
import type { Career } from "../career";
import { withObjectiveChanges } from "../club-objectives";
import { withMarketFacts } from "../market-deals";
import type { MarketState } from "../market-people";
import { calendarDay } from "../weeks";
import { clubNow } from "./club-now";
import type { OfferedEffect } from "./offer";

// What a decision moves, as facts that name it (plan 55, R3): when it is
// answered and when what it left pending is settled.

/** Whose effects they are and the season they count from. */
interface Source {
	readonly dilemma: string;
	readonly team: string;
	readonly season: number;
	/** The objective of the split they change. */
	readonly objective?: string;
	/** The season day a passing raise lasts until. */
	readonly until?: number;
}

export const effectFacts = (
	effects: readonly OfferedEffect[],
	{ dilemma, team, season, objective, until }: Source,
): Emitted[] =>
	effects.map((effect) =>
		effect.kind === "target"
			? {
					type: "career.objectiveChanged",
					...{ team, season, objective, target: effect.target, dilemma },
				}
			: {
					type: "finance.adjusted",
					team,
					season: effect.season === "next" ? season + 1 : season,
					kind: effect.kind,
					amount: effect.amount,
					dilemma,
					...(effect.until && { until }),
				},
	);

/** The season day the window between splits closes on, if it is still to. */
export function splitWindowDay(career: Career, { year }: RunningSeason) {
	const closes = clubNow(career)?.windowCloses.betweenSplits ?? null;
	return closes === null ? null : closes - calendarDay(year, 0);
}

export const applyFacts = (state: MarketState, facts: readonly Emitted[]) =>
	withObjectiveChanges(withMarketFacts(state, facts), facts);
