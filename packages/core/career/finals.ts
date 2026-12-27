import type { StageGraph } from "../competition/stage-model";
import type { HonourEvent } from "../players/popularity";
import type { AwardRows } from "./awards";
import { finalPlacings } from "./placings";

// Who won and who lost the final of each competition of the career (plan 27).

const INTERNATIONALS: Readonly<Record<string, HonourEvent>> = {
	worlds: "worlds",
	msi: "msi",
	"first-stand": "firstStand",
};
/** What a competition of the career counts as; `undefined`, nothing. */
export const honourEvent = (
	{ leagues }: Pick<StageGraph, "leagues">,
	competition: string,
): HonourEvent | undefined =>
	leagues.has(competition) ? "league" : INTERNATIONALS[competition];

interface Final {
	readonly year: number;
	readonly competition: string;
	readonly event: HonourEvent;
	readonly champion: string;
	/** Who lost the final; without an MVP of it a table decided: nobody did. */
	readonly second: string | undefined;
}
/** Who won each competition that finished, and who lost its final. */
export const careerFinals = ({
	graph,
	rows,
}: {
	readonly graph: StageGraph;
	readonly rows: AwardRows;
}): Final[] =>
	rows.honours.flatMap((row) => {
		const { year, competition, team: champion, mvp } = row;
		const event = honourEvent(graph, competition);
		if (!event) return [];
		const [, second] = mvp
			? finalPlacings(graph, rows.placings, year, competition)
			: [];
		return [{ year, competition, event, champion, second: second?.team }];
	});
