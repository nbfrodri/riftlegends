import type { BoardObjective, Competition } from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { stageKey } from "../competition/stage-model";
import type { Standings } from "../competition/standings";

// The board's objectives (plan 14, O1 to O5). Pure and without dice: they come
// from the team's rank among the teams of its league, and their verdicts from
// the season's results. A verdict changes nothing else in Phase 5 (P4).

type Placement = Extract<BoardObjective, { kind: "placement" }>;

/** What the board reads: the competitions and teams of `season.create`. */
export interface BoardContent {
	readonly competitions: readonly Competition[];
	readonly teams: readonly {
		readonly id: string;
		readonly competition: string;
		readonly rank: number;
	}[];
}

export interface BoardObjectives {
	/** The team's place among the teams of its league by seed, from 1. */
	readonly leagueRank: number;
	readonly leagueSize: number;
	readonly objectives: BoardObjective[];
}

export type ObjectiveVerdict =
	| { objective: string; met: boolean; placement: number }
	| { objective: string; met: boolean; qualified: string | null };

const MSI = "msi";
const WORLDS = "worlds";

type Stage = Competition["stages"][number];

/** The stages of each split, in order; a league without splits is one. */
function splitsOf(competition: Competition) {
	const splits = new Map<Placement["split"], Stage[]>();
	for (const stage of competition.stages) {
		const split = stage.name?.split;
		splits.set(split, [...(splits.get(split) ?? []), stage]);
	}
	return [...splits];
}

const byRank = (
	a: BoardContent["teams"][number],
	b: BoardContent["teams"][number],
) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The objectives of `team` (O1): one per split of its league and one to
 * qualify for an international. The top quarter is asked for every final and
 * for Worlds; the second quarter, for a top 4 and for MSI or Worlds; the
 * bottom half, for the playoffs while its rank fits them, else not to finish
 * last.
 */
export function boardObjectives(
	content: BoardContent,
	team: string,
): BoardObjectives {
	const own = content.teams.find(({ id }) => id === team);
	const league = content.competitions.find(({ id }) => id === own?.competition);
	if (!own || !league) throw new Error(`${team} plays in no league`);
	const rivals = content.teams
		.filter(({ competition }) => competition === league.id)
		.sort(byRank);
	const leagueRank = rivals.findIndex(({ id }) => id === team) + 1;
	const leagueSize = rivals.length;
	// Where the rank starts, as a share of the league: below 1/4, below 1/2.
	const tier =
		(leagueRank - 1) * 4 < leagueSize
			? 0
			: (leagueRank - 1) * 2 < leagueSize
				? 1
				: 2;
	const objectives: BoardObjective[] = splitsOf(league).map(
		([split, stages]) => {
			const playoffs = stages.at(-1)?.play.size ?? 0;
			const target =
				tier === 0
					? "final"
					: tier === 1
						? "top4"
						: leagueRank <= playoffs
							? "playoffs"
							: "notLast";
			return {
				id: split ? `${league.id}/${split}` : league.id,
				kind: "placement",
				competition: league.id,
				...(split && { split }),
				target,
			};
		},
	);
	const reachable = new Set(league.slots?.map(({ to }) => to));
	const to = (tier === 0 ? [WORLDS] : tier === 1 ? [MSI, WORLDS] : []).filter(
		(event) => reachable.has(event),
	);
	if (to.length) objectives.push({ id: "qualify", kind: "qualify", to });
	return { leagueRank, leagueSize, objectives };
}

/** The same results are available from the previous season's competition facts. */
export interface BoardStage {
	readonly done: boolean;
	readonly standings: Pick<Standings, "rows">;
}

export interface BoardSeason
	extends Pick<RunningSeason, "year" | "formats" | "graph" | "qualifications"> {
	readonly stages: ReadonlyMap<string, BoardStage>;
}

/** The stages of the split of `objective`, in order. */
function splitStages(season: BoardSeason, { competition, split }: Placement) {
	const format = season.formats.find(({ id }) => id === competition);
	return format ? (new Map(splitsOf(format)).get(split) ?? []) : [];
}

/**
 * Where `team` finished a split, once every stage of it is done: teams that
 * reached a later stage rank above, then the place in that stage. Tied teams
 * share the better place.
 */
function splitPlacement(
	season: BoardSeason,
	objective: Placement,
	team: string,
) {
	const { competition } = objective;
	const stages = splitStages(season, objective);
	const reached = new Map<string, { stage: number; rank: number }>();
	for (const [index, { id }] of stages.entries()) {
		const progress = season.stages.get(stageKey({ competition, stage: id }));
		if (!progress?.done) return undefined;
		for (const { team: entrant, rank } of progress.standings.rows)
			reached.set(entrant, { stage: index, rank });
	}
	const own = reached.get(team);
	if (!own) return undefined;
	let ahead = 0;
	for (const other of reached.values())
		if (
			other.stage > own.stage ||
			(other.stage === own.stage && other.rank < own.rank)
		)
			ahead++;
	return {
		placement: ahead + 1,
		teams: reached.size,
		playoffs: own.stage === stages.length - 1,
	};
}

/** Whether `stages` of `competition` have played a series, or finished. */
function underWay(
	season: RunningSeason,
	competition: string,
	stages: readonly { readonly id: string }[],
) {
	return stages.some(({ id }) => {
		const progress = season.stages.get(stageKey({ competition, stage: id }));
		return progress?.done || (progress?.played.length ?? 0) > 0;
	});
}

/**
 * Whether the board of `team` that takes over now inherits `objective` (C7,
 * decision of 16-12): a split once a series of it is played; the season's
 * objective once a series of the team's league is.
 */
export function inheritedOnArrival(
	season: RunningSeason,
	team: string,
	objective: BoardObjective,
) {
	if (objective.kind === "placement")
		return underWay(
			season,
			objective.competition,
			splitStages(season, objective),
		);
	const league = season.graph.teams.get(team)?.competition;
	const format = season.formats.find(({ id }) => id === league);
	return !!league && !!format && underWay(season, league, format.stages);
}

const PLACEMENT_MET: Record<
	Placement["target"],
	(at: NonNullable<ReturnType<typeof splitPlacement>>) => boolean
> = {
	final: ({ placement }) => placement <= 2,
	top4: ({ placement }) => placement <= 4,
	playoffs: ({ playoffs }) => playoffs,
	notLast: ({ placement, teams }) => placement < teams,
};

/**
 * Whether `team` qualified for one of `to`: known when it did, when every place
 * its league sends to each of them is filled, or when its league is over and
 * no place can fill any more.
 */
function qualification(
	season: BoardSeason,
	to: readonly string[],
	team: string,
) {
	const league = season.graph.teams.get(team)?.competition;
	const facts = [...season.qualifications.values()];
	const qualified = to.find((event) =>
		facts.some((fact) => fact.to === event && fact.team === team),
	);
	if (qualified) return qualified;
	const over = [...season.graph.nodes].every(
		([key, node]) =>
			node.ref.competition !== league || season.stages.get(key)?.done,
	);
	const filled = (event: string) =>
		facts.filter((fact) => fact.to === event && fact.from === league).length >=
		(season.graph.incoming.get(event) ?? []).filter(
			(place) => place.league === league,
		).length;
	return over || to.every(filled) ? null : undefined;
}

/**
 * The verdicts the season now allows on the objectives of `team` not yet
 * resolved (O3, O4), in their order.
 */
export function resolveObjectives(
	season: BoardSeason,
	team: string,
	objectives: readonly BoardObjective[],
	resolved: readonly string[],
): ObjectiveVerdict[] {
	return objectives.flatMap((objective): ObjectiveVerdict[] => {
		if (resolved.includes(objective.id)) return [];
		if (objective.kind === "qualify") {
			const qualified = qualification(season, objective.to, team);
			return qualified === undefined
				? []
				: [{ objective: objective.id, met: qualified !== null, qualified }];
		}
		const at = splitPlacement(season, objective, team);
		return at
			? [
					{
						objective: objective.id,
						met: PLACEMENT_MET[objective.target](at),
						placement: at.placement,
					},
				]
			: [];
	});
}
