import type { CareerOverview } from "@rift-legends/contracts";
import type { SeasonOverview } from "../../competition/season";

// Which phase the career's home shows next to the board (plan 14, I2; #2232).

type Series = { competition: string; stage: string };
type StageRow = SeasonOverview["competitions"][number]["stages"][number];

export interface Phase extends Series {
	row: StageRow;
	/** It closes its split: whoever wins its final is champion. */
	closes: boolean;
}

export const isBracket = ({ play }: Pick<StageRow, "play">) =>
	play === "singleElim" || play === "doubleElim";

function phaseOf(season: SeasonOverview, { competition, stage }: Series) {
	const stages =
		season.competitions.find(({ id }) => id === competition)?.stages ?? [];
	const row = stages.find((entry) => entry.stage === stage);
	if (!row) return undefined;
	const split = stages.filter((entry) => entry.name?.split === row.name?.split);
	return { competition, stage, row, closes: row === split.at(-1) };
}

/**
 * The phases of the team's next series and of its latest ones, first the one
 * to show: the next, unless it is a table nobody has played in yet. Until it
 * starts, how the last one ended says more.
 */
export function homePhases(
	{ next, recent }: CareerOverview,
	season: SeasonOverview,
): Phase[] {
	const phases = [...(next ? [next] : []), ...recent].flatMap(
		(series) => phaseOf(season, series) ?? [],
	);
	const [first, ...others] = phases;
	const empty =
		next && first && !isBracket(first.row) && first.row.status === "pending";
	return empty ? [...others, first] : phases;
}
