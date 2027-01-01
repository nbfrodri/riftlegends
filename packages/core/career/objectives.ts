import type { BoardObjective, Competition } from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { eventPlaces } from "../competition/region-seats";
import {
	type StageRef,
	sourcesOf,
	splitsOf,
	stageKey,
} from "../competition/stage-model";
import type { Standings } from "../competition/standings";
import { BY_PLACE, type ObjectiveRule, objectivesOf } from "./objective-rules";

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

const byRank = (
	a: BoardContent["teams"][number],
	b: BoardContent["teams"][number],
) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The objectives of `team` (O1): one per split of its league and, for the
 * first clubs, one to qualify for an international, as `rule` gives them from
 * its place in the league.
 */
export function boardObjectives(
	content: BoardContent,
	team: string,
	rule: ObjectiveRule = BY_PLACE,
): BoardObjectives {
	const own = content.teams.find(({ id }) => id === team);
	const league = content.competitions.find(({ id }) => id === own?.competition);
	if (!own || !league) throw new Error(`${team} plays in no league`);
	const rivals = content.teams
		.filter(({ competition }) => competition === league.id)
		.sort(byRank);
	const leagueRank = rivals.findIndex(({ id }) => id === team) + 1;
	const leagueSize = rivals.length;
	const club = { league, place: leagueRank, size: leagueSize };
	return { leagueRank, leagueSize, objectives: objectivesOf(rule, club) };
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

/** What the place in a split is read from. */
export type PlayedSplits = Pick<BoardSeason, "formats" | "stages">;

/** The stages of the split of `objective`, in order. */
export function splitStages(
	season: PlayedSplits,
	{ competition, split }: Placement,
) {
	const format = season.formats.find(({ id }) => id === competition);
	return format ? (new Map(splitsOf(format)).get(split) ?? []) : [];
}

/**
 * Where each team finished a split, once every stage of it is done: teams that
 * reached a later stage rank above, then the place in that stage. Tied teams
 * share the better place.
 */
export function splitField(season: PlayedSplits, objective: Placement) {
	const { competition } = objective;
	const reached = new Map<string, { stage: number; rank: number }>();
	for (const [index, { id }] of splitStages(season, objective).entries()) {
		const progress = season.stages.get(stageKey({ competition, stage: id }));
		if (!progress?.done) return undefined;
		for (const { team: entrant, rank } of progress.standings.rows)
			reached.set(entrant, { stage: index, rank });
	}
	const all = [...reached.values()];
	const placeOf = ({ stage, rank }: (typeof all)[number]) =>
		1 +
		all.filter(
			(other) =>
				other.stage > stage || (other.stage === stage && other.rank < rank),
		).length;
	return new Map(
		[...reached].map(([team, own]) => [team, { ...own, place: placeOf(own) }]),
	);
}

/** Where `team` finished a split, once every stage of it is done. */
function splitPlacement(
	season: BoardSeason,
	objective: Placement,
	team: string,
) {
	const reached = splitField(season, objective);
	const own = reached?.get(team);
	if (!reached || !own) return undefined;
	return {
		placement: own.place,
		teams: reached.size,
		playoffs: own.stage === splitStages(season, objective).length - 1,
	};
}

/**
 * Whether `team` plays, or can still play, a stage. Its seats are read back
 * through the stages they come from, so it is known as soon as the last one
 * that could lead there ends, not when every one has (#2236).
 */
function canPlay(season: PlayedSplits, ref: StageRef, team: string): boolean {
	const rows = (at: StageRef) => {
		const progress = season.stages.get(stageKey(at));
		return progress?.done ? progress.standings.rows : undefined;
	};
	const played = rows(ref);
	if (played) return played.some((row) => row.team === team);
	const stage = season.formats
		.find(({ id }) => id === ref.competition)
		?.stages.find(({ id }) => id === ref.stage);
	return (
		!!stage &&
		sourcesOf(stage).some((source) => {
			if (source.kind === "fixed") return source.teams.includes(team);
			if (source.kind !== "standing" && source.kind !== "bracket") return true;
			const { competition = ref.competition, stage: from } = source;
			const origin = { competition, stage: from };
			const row = rows(origin)?.find((entrant) => entrant.team === team);
			if (!row) return !rows(origin) && canPlay(season, origin, team);
			return (
				source.kind === "bracket" ||
				(row.rank >= source.from && row.rank <= source.to)
			);
		})
	);
}

/** Whether `team` plays, or can still play, the split of `objective`. */
const canReach = (season: PlayedSplits, objective: Placement, team: string) =>
	splitStages(season, objective).some(({ id: stage }) =>
		canPlay(season, { competition: objective.competition, stage }, team),
	);

/**
 * The `objectives` of `team` without a verdict, whose ids are `given`, that it
 * can still meet: not those of a split it no longer reaches, which never get
 * one (#2236).
 */
export const pendingObjectives = (
	season: PlayedSplits,
	team: string,
	objectives: readonly BoardObjective[],
	given: readonly string[],
) =>
	objectives.filter(
		(objective) =>
			!given.includes(objective.id) &&
			(objective.kind === "qualify" || canReach(season, objective, team)),
	);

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
	top6: ({ placement }) => placement <= 6,
	playoffs: ({ playoffs }) => playoffs,
	notLast: ({ placement, teams }) => placement < teams,
};

/**
 * Whether `team` qualified for one of `to`: known when it did, when every place
 * its league sends to each of them is filled, or when its league is over and
 * no place can fill any more. Never lost while an earlier event can still give
 * its league a place more (the MSI for Worlds, #2033).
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
	const results = new Map([...season.stages].filter(([, { done }]) => done));
	const lost = to.every((event) => {
		const { places, decided } = eventPlaces(season.graph, event, results);
		const filled = () =>
			facts.filter((fact) => fact.to === event && fact.from === league)
				.length >= places.filter((place) => place.league === league).length;
		return decided && (over || filled());
	});
	return lost ? null : undefined;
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
