import type { ProjectionContext } from "./projections";

export interface SeasonCreated {
	year: number;
	competitions: {
		id: string;
		stages: {
			id: string;
			play?: { type: string; grandFinal?: number | null };
		}[];
	}[];
}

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
			.filter(({ stages }) => {
				const play = stages.at(-1)?.play;
				return (
					play?.type === "singleElim" ||
					(play?.type === "doubleElim" && play.grandFinal !== null)
				);
			})
			.map(({ id }) => [id, null]),
	);
	return { team, year, day: 0, finals, candidates };
}
