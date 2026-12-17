import type { SeasonInput } from "./reputation";

// The stages a season finished, as its record reads them (R3): where the
// teams of a league got, what a team won and whether its league is over.

type Competition = SeasonInput["competitions"][number];

/** A finished stage's competition, its index in it and if it is the last. */
function stageIn(
	competitions: SeasonInput["competitions"],
	competition: string,
	stage: string,
) {
	const own = competitions.find(({ id }) => id === competition);
	const index = own?.stages.findIndex(({ id }) => id === stage) ?? -1;
	if (!own || index < 0) return null;
	return { own, index, last: index === own.stages.length - 1 };
}

/**
 * Where each team of `league` got in the finished stages, the competitions
 * `team` won and whether `league` is over.
 */
export function leagueStages(
	{ competitions, finished }: SeasonInput,
	team: string,
	league: string,
) {
	const reached = new Map<string, [number, number]>();
	const won: Competition[] = [];
	let done = false;
	for (const { competition, stage, standings } of finished) {
		const at = stageIn(competitions, competition, stage);
		if (!at) continue;
		if (competition === league)
			for (const row of standings) reached.set(row.team, [at.index, row.rank]);
		if (at.last && standings.find(({ rank }) => rank === 1)?.team === team)
			won.push(at.own);
		if (at.last && competition === league) done = true;
	}
	return { reached, won, done };
}
