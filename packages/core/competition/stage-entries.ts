import type { CoreError } from "@rift-legends/contracts";
import { max } from "../math/int";
import {
	awardPlaces,
	type Qualification,
	type StageOutcome,
	type StageOutcomes,
} from "./qualification";
import { enteringPlaces } from "./region-seats";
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

// Which teams enter a stage, from what its sources give, before any draw.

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

export interface StageSeed extends Entry {
	readonly league: string;
	readonly region: string;
	/** Position in the source list, before drawing any pots. */
	readonly initialSeed: number;
	readonly seed: number;
	readonly pot?: number;
	readonly group?: number | undefined;
}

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
	| { status: "pending"; waitingFor: readonly StageRef[] }
	| { status: "error"; error: CoreError }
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
