import type { CoreError } from "@rift-legends/contracts";
import { max } from "../math/int";
import { drawStage } from "./bracket-draw";
import {
	awardPlaces,
	type Qualification,
	type StageOutcome,
	type StageOutcomes,
} from "./qualification";
import { enteringPlaces } from "./region-seats";
import {
	drawStageGroup,
	keptEntrants,
	openingPairs,
	type StageDraw,
	seedGroups,
	seedStage,
} from "./stage-draw";
import {
	drawnGroup,
	type StageGraph,
	type StageNode,
	type StageRef,
	sourceRef,
	sourcesOf,
	stageError,
	stageKey,
} from "./stage-model";
import type { Explanation } from "./tiebreak";

export { buildStageGraph } from "./stage-graph";
export { stageKey } from "./stage-model";

type EntrantSource =
	| { kind: "fixed"; position: number }
	| {
			kind: "standing";
			stage: StageRef;
			rank: number;
			group?: "winner" | "loser";
			explanation: Explanation;
	  }
	| {
			kind: "bracket";
			stage: StageRef;
			match: string;
			result: "winner" | "loser";
	  }
	| Qualification;

interface Entry {
	readonly team: string;
	readonly source: EntrantSource;
}

interface StageSeed extends Entry {
	readonly league: string;
	readonly region: string;
	/** Position in the source list, before drawing any pots. */
	readonly initialSeed: number;
	readonly seed: number;
	readonly pot?: number;
	readonly group?: number | undefined;
}

type Resolution =
	| { status: "pending"; waitingFor: readonly StageRef[] }
	| { status: "error"; error: CoreError }
	| {
			status: "ready";
			entrants: readonly StageSeed[];
			groups: readonly (readonly string[])[] | undefined;
			relaxed: readonly "league"[];
			/** The draw that ordered the seeds, if the stage has one. */
			draw?: StageDraw;
	  };

type StageSource = ReturnType<typeof sourcesOf>[number];

function completedEntries(
	source: Extract<StageSource, { kind: "standing" | "bracket" }>,
	stage: StageRef,
	outcome: StageOutcome,
): Entry[] | undefined {
	if (source.kind === "standing") {
		const standings = source.group
			? outcome.groups?.[source.group]
			: outcome.standings;
		if (!standings || standings.pending.length) return undefined;
		return standings.rows
			.filter((row) => row.rank >= source.from && row.rank <= source.to)
			.sort((a, b) => a.rank - b.rank)
			.map(({ team, rank, explanation }) => ({
				team,
				source: {
					kind: "standing",
					stage,
					rank,
					explanation,
					...(source.group && { group: source.group }),
				},
			}));
	}
	const match = outcome.bracket?.matches.find(
		(match) => match.id === source.match,
	);
	if (match?.status === "skipped") return [];
	const team = match?.[source.result];
	return team == null
		? undefined
		: [
				{
					team,
					source: {
						kind: "bracket",
						stage,
						match: source.match,
						result: source.result,
					},
				},
			];
}

function qualifiedEntries(
	graph: StageGraph,
	node: StageNode,
	source: Parameters<typeof enteringPlaces>[2],
	outcomes: StageOutcomes,
	waiting: Map<string, StageRef>,
): Entry[] {
	const seats = enteringPlaces(graph, node, source, outcomes);
	if ("pending" in seats) {
		waiting.set(stageKey(seats.pending), seats.pending);
		return [];
	}
	const { places } = seats;
	const byLeague = new Map<string, ReadonlyMap<number, Entry>>();
	const lastPlaces = new Map<string, number>();
	for (const { league, place } of places)
		lastPlaces.set(league, max(lastPlaces.get(league) ?? 0, place));
	for (const [league, lastPlace] of lastPlaces) {
		const resolved = awardPlaces(
			graph,
			node.ref.competition,
			league,
			lastPlace,
			outcomes,
		);
		if ("places" in resolved) byLeague.set(league, resolved.places);
		else
			for (const stage of resolved.pending) waiting.set(stageKey(stage), stage);
	}
	return places.flatMap(({ league, place }) => {
		const entry = byLeague.get(league)?.get(place);
		return entry ? [entry] : [];
	});
}

function earlierEntries(
	node: StageNode,
	source: Parameters<typeof completedEntries>[0],
	outcomes: StageOutcomes,
	waiting: Map<string, StageRef>,
): Entry[] {
	const stage = sourceRef(source, node);
	const key = stageKey(stage);
	const outcome = outcomes.get(key);
	const entries = outcome && completedEntries(source, stage, outcome);
	if (!entries) waiting.set(key, stage);
	return entries ?? [];
}

type EntryList =
	| Exclude<Resolution, { status: "ready" }>
	| { status: "listed"; entries: Omit<StageSeed, "seed">[] };

/** The entries of known teams, with their league and region. */
const withOrigin = (graph: StageGraph, entries: readonly Entry[]) =>
	entries.flatMap((entry, index) => {
		const team = graph.teams.get(entry.team);
		if (!team) return [];
		const { competition: league, region } = team;
		return [{ ...entry, initialSeed: index + 1, league, region }];
	});

/** The entries of a stage its sources already give, and the stages it waits for. */
function knownEntries(
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
) {
	const waiting = new Map<string, StageRef>();
	const entries = sourcesOf(node.stage).flatMap((source): Entry[] => {
		if (source.kind === "fixed")
			return source.teams.map((team, index) => ({
				team,
				source: { kind: "fixed", position: index + 1 },
			}));
		if (source.kind === "standing" || source.kind === "bracket")
			return earlierEntries(node, source, outcomes, waiting);
		return qualifiedEntries(graph, node, source, outcomes, waiting);
	});
	return { entries, waiting };
}

/** Whether `team` already has a place in a stage, though others are open. */
export const isEntrant = (
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
	team: string,
) =>
	knownEntries(graph, node, outcomes).entries.some(
		(entry) => entry.team === team,
	);

/** The entry list of a stage, in source order and before any draw. */
export function stageEntries(
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
): EntryList {
	const { entries, waiting } = knownEntries(graph, node, outcomes);
	if (waiting.size)
		return { status: "pending", waitingFor: [...waiting.values()] };

	const listed = withOrigin(graph, entries);
	const distinct = new Set(entries.map((entry) => entry.team));
	if (distinct.size !== entries.length || listed.length !== entries.length) {
		return {
			status: "error",
			error: stageError(node, "invalid-format", { path: "entrants" }),
		};
	}
	const group = drawnGroup(node);
	const needed = node.stage.play.size * (group?.count ?? 1);
	if (entries.length !== needed) {
		return {
			status: "error",
			error: stageError(node, "not-enough-teams", {
				needed,
				available: entries.length,
			}),
		};
	}
	return { status: "listed", entries: listed };
}

/**
 * Resolve the seed list from the supplied results without updating the season.
 * A draw already made (`kept`) is not drawn again: it orders the seeds.
 */
export function resolveStage(
	graph: StageGraph,
	ref: StageRef,
	outcomes: StageOutcomes,
	rootSeed: number,
	season: number,
	kept?: StageDraw,
): Resolution {
	const node = graph.nodes.get(stageKey(ref));
	if (!node)
		return {
			status: "error",
			error: { code: "invalid-stage-ref", params: { ...ref } },
		};
	const listed = stageEntries(graph, node, outcomes);
	if (listed.status !== "listed") return listed;
	const ordered = listed.entries;
	if (kept)
		return {
			status: "ready",
			entrants: keptEntrants(ordered, kept),
			groups: undefined,
			relaxed: kept.kind ? kept.relaxed : [],
			draw: kept,
		};
	const group = drawnGroup(node);
	if (group) {
		const { entrants, relaxed } = drawStageGroup(
			node,
			ordered,
			group,
			rootSeed,
			season,
		);
		return {
			status: "ready",
			entrants,
			groups: undefined,
			relaxed,
			draw: {
				kind: "pots",
				tiers: entrants.map(({ team, pot }) => ({ team, tier: pot })),
				pairs: openingPairs(
					node,
					entrants.map(({ team }) => team),
				),
				relaxed: [...relaxed],
			},
		};
	}
	const drawn = drawStage(graph, node, ordered, outcomes, rootSeed, season);
	const seeded = drawn?.entrants ?? seedStage(node, ordered, rootSeed, season);
	const { groups, relaxed } = seedGroups(node, seeded);
	const groupOf = new Map(
		groups?.flatMap((teams, index) =>
			teams.map((team) => [team, index + 1] as const),
		),
	);
	return {
		status: "ready",
		entrants: seeded.map((entry) => ({
			...entry,
			group: groupOf.get(entry.team),
		})),
		groups,
		relaxed,
		...(drawn && { draw: drawn.draw }),
	};
}
