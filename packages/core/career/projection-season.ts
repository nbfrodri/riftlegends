import type { ProjectionContext } from "./projections";

interface CreatedStage {
	id: string;
	play?: { type: string; grandFinal?: number | null };
}

export interface SeasonCreated {
	year: number;
	competitions: { id: string; stages: CreatedStage[] }[];
}

/** Whether a final decides the stage, and not a table. */
export const hasFinal = ({ play }: Pick<CreatedStage, "play">) =>
	play?.type === "singleElim" ||
	(play?.type === "doubleElim" && play.grandFinal !== null);

/** What the fold keeps of a season that opens: whose club, and its finals. */
export function startSeason(
	team: string,
	{ year, competitions }: SeasonCreated,
): ProjectionContext {
	const finals = Object.fromEntries(
		competitions.map(({ id, stages }) => [id, stages.at(-1)?.id ?? ""]),
	);
	const candidates = Object.fromEntries(
		competitions
			.filter(({ stages }) => hasFinal(stages.at(-1) ?? {}))
			.map(({ id }) => [id, null]),
	);
	return { team, year, day: 0, finals, candidates };
}
