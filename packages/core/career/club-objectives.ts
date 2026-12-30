import {
	type BoardObjective,
	careerFacts,
	type ObjectiveChange,
} from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { BY_PLACE, BY_QUARTER } from "./objective-rules";
import {
	type BoardObjectives,
	type BoardSeason,
	boardObjectives,
	resolveObjectives,
} from "./objectives";
import { prestigeContent } from "./prestige";

// What the board of a club asks for (plan 55, B1): the objectives of its place
// (O1) plus what its decisions changed. Budgets, trust, AI managers, arrivals,
// signings and screens read them here; only what comes before any career reads
// `boardObjectives` itself.

/** What a career keeps of how its boards ask. */
export interface AskedRules {
	/**
	 * What decisions changed in the objectives of any club, last season and this
	 * one (plan 55, B1). It comes from the facts, never from the save.
	 */
	readonly objectiveChanges: readonly ObjectiveChange[];
	/** The first season whose boards ask by place (#2236); none, if not yet. */
	readonly askedByPlaceSince?: number;
}

/** What a club's objectives read of the career, besides its season. */
export type Asked = AskedRules & Pick<Career, "finances">;

const withChange = (
	objectives: readonly BoardObjective[],
	{ objective: changed, target }: ObjectiveChange,
) =>
	objectives.map((objective) =>
		objective.kind === "placement" && objective.id === changed
			? { ...objective, target }
			: objective,
	);

/** The objectives of each club in `season`, the one in play or the one before. */
export function clubObjectives(
	season: Pick<BoardSeason, "year" | "graph" | "formats">,
	{ finances, objectiveChanges, askedByPlaceSince = Infinity }: Asked,
) {
	const content = prestigeContent(season, finances);
	// A season keeps the rule it started with (#2236).
	const rule = season.year >= askedByPlaceSince ? BY_PLACE : BY_QUARTER;
	return (team: string): BoardObjectives => {
		const board = boardObjectives(content, team, rule);
		return {
			...board,
			objectives: objectiveChanges
				.filter(
					(change) => change.season === season.year && change.team === team,
				)
				.reduce(withChange, board.objectives),
		};
	};
}

/** The changes `facts` tell, in their order: the last one on each counts. */
export const objectiveChangesOf = (
	facts: readonly Emitted[],
): ObjectiveChange[] =>
	facts
		.filter(({ type }) => type === "career.objectiveChanged")
		.flatMap((row) => {
			const fact = careerFacts.schema.parse({ position: 0, ...row });
			if (fact.type !== "career.objectiveChanged") return [];
			const { type: _, position: __, ...change } = fact;
			return [change];
		});

/** A verdict already given is never judged by another objective. */
function refuseResolved(
	{ season: { season }, ...asked }: Career,
	{ team, season: year, objective }: ObjectiveChange,
) {
	if (!season || year > season.year) return;
	const { objectives } = clubObjectives(season, asked)(team);
	const resolved = resolveObjectives(season, team, objectives, []);
	if (year < season.year || resolved.some((row) => row.objective === objective))
		throw new RangeError(`${objective} of ${team} in ${year} is resolved`);
}

/**
 * The career once `facts` changed what boards ask for. The objectives of the
 * user's board are saved with the career, so they change with them.
 */
export function withObjectiveChanges(
	career: Career,
	facts: readonly Emitted[],
): Career {
	const changes = objectiveChangesOf(facts);
	for (const change of changes) refuseResolved(career, change);
	return {
		...career,
		objectiveChanges: [...career.objectiveChanges, ...changes],
		objectives: changes
			.filter(({ team }) => team === career.team && !career.sacked)
			.reduce(withChange, career.objectives),
	};
}
