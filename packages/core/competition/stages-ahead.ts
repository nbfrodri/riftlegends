import type { StagesAheadView } from "@rift-legends/contracts";
import type { RunningSeason, SeasonSession } from "./handlers";
import type { StageProgress } from "./season-stages";
import { isEntrant } from "./stage-entries";
import { type StageNode, stageKey } from "./stage-model";
import { bracketExits, stageRace, takenFrom } from "./stage-race";

// Where a team still has to play, as far as the results tell (#2241): a rival
// or a stage to be decided does not leave it out of the event.

type Season = Pick<RunningSeason, "graph" | "stages" | "outcomes">;

/** Whether a team is still in a bracket, which its last loss may take it from. */
function isInBracket(
	{ graph }: Season,
	node: StageNode,
	{ matches }: NonNullable<StageProgress["bracket"]>,
	team: string,
) {
	const own = matches.filter(
		({ status, teamA, teamB }) =>
			status !== "skipped" && (teamA === team || teamB === team),
	);
	const last = own.at(-1);
	if (!last) return false;
	// Its last win takes it to a series or a stage that others decide.
	if (last.status !== "done" || last.winner === team) return true;
	return bracketExits(graph, node).get(last.id)?.loser !== undefined;
}

/** Whether a team still has something to play for in a stage under way. */
function isInStage(
	season: Season,
	node: StageNode,
	stage: StageProgress,
	team: string,
) {
	if (stage.bracket) return isInBracket(season, node, stage.bracket, team);
	if (stage.fixtures.some(({ teams }) => teams.includes(team))) return true;
	if (!stage.standings.rows.some((row) => row.team === team)) return false;
	const race = stageRace(season, node.ref, team);
	if (!race?.settled || race.reach !== "out") return true;
	// A place out of the playoffs can still lead to series for the seeds.
	return takenFrom(season.graph, node).some(
		({ source }) =>
			source.kind === "standing" &&
			race.places.some(
				({ reach, from, to }) =>
					reach === "out" && source.from <= to && from <= source.to,
			),
	);
}

/** The unfinished stages with a place for `team`, in the order of the season. */
export function stagesAhead(season: Season, team: string): StagesAheadView {
	const { graph, stages, outcomes } = season;
	return [...graph.nodes.values()]
		.filter((node) => {
			const stage = stages.get(stageKey(node.ref));
			if (!stage) return isEntrant(graph, node, outcomes, team);
			return !stage.done && isInStage(season, node, stage, team);
		})
		.map(({ ref }) => ref);
}

/** The `competition.ahead` query. */
export const aheadView = (
	{ season }: SeasonSession,
	{ team }: { readonly team: string },
) => (season ? stagesAhead(season, team) : []);
