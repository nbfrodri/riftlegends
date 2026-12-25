import {
	type Competition,
	type CoreError,
	validateFormat,
} from "@rift-legends/contracts";
import { bracketFor } from "./bracket";
import { referenceSeats } from "./region-seats";
import { collectSource, type Entrants } from "./stage-entrants";
import {
	type AwardRule,
	drawnGroup,
	drawPots,
	type IncomingPlace,
	type SeasonTeam,
	type StageGraph,
	type StageNode,
	type StageRef,
	sizePerGroup,
	sourcesOf,
	stageError,
	stageKey,
} from "./stage-model";

const invalidFormat = (path: string): CoreError => ({
	code: "invalid-format",
	params: { path },
});

function recordAward(
	awards: Map<string, Map<string, AwardRule[]>>,
	slot: AwardRule["slot"],
	stage: StageRef,
) {
	const league = stage.competition;
	const byLeague = awards.get(slot.to) ?? new Map<string, AwardRule[]>();
	const rules = byLeague.get(league) ?? [];
	const firstPlace = 1 + rules.reduce((n, rule) => n + rule.slot.count, 0);
	rules.push({ slot, stage, firstPlace });
	byLeague.set(league, rules);
	awards.set(slot.to, byLeague);
}

function awardRules(
	competitions: readonly Competition[],
	nodes: ReadonlyMap<string, StageNode>,
) {
	const awards = new Map<string, Map<string, AwardRule[]>>();
	for (const competition of competitions) {
		for (const slot of competition.slots ?? []) {
			const target = competitions.find((c) => c.id === slot.to);
			if (competition.kind !== "league" || target?.kind !== "international") {
				return {
					error: {
						code: "slots-mismatch",
						params: { competition: slot.to, actual: slot.count, expected: 0 },
					} as CoreError,
				};
			}
			const stage = {
				competition: competition.id,
				stage: slot.stage ?? (competition.stages.at(-1)?.id as string),
			};
			const origin = nodes.get(stageKey(stage));
			if (!origin)
				return {
					error: {
						code: "invalid-stage-ref",
						params: { ...stage },
					} as CoreError,
				};

			recordAward(awards, slot, stage);
		}
	}
	return { awards };
}

/** The seats of every event that takes teams from the leagues. */
function eventSeats(
	competitions: readonly Competition[],
	awards: StageGraph["awards"],
	nodes: ReadonlyMap<string, StageNode>,
) {
	const incoming = new Map<string, readonly IncomingPlace[]>();
	const seatings = new Map<string, NonNullable<Competition["seating"]>>();
	// In the order the leagues first name them, which the facts follow.
	for (const event of new Set([
		...awards.keys(),
		...competitions.flatMap(({ id, seating }) => (seating ? [id] : [])),
	])) {
		const competition = competitions.find(({ id }) => id === event);
		if (!competition) continue;
		const { seating } = competition;
		const result = referenceSeats(competition, awards.get(event), nodes);
		if ("error" in result) return result;
		incoming.set(event, result.seats);
		if (seating) seatings.set(event, seating);
	}
	return { incoming, seatings };
}

interface Edges {
	readonly keys: Set<string>;
	readonly ownPlaces: Set<IncomingPlace>;
}

function collectEdges(
	graph: StageGraph,
	node: StageNode,
	edges: Edges,
): CoreError | undefined {
	const { stage } = node;
	const add = (ref: StageRef) => {
		const key = stageKey(ref);
		const origin = graph.nodes.get(key);
		if (
			!origin ||
			(ref.competition === node.ref.competition &&
				origin.stageIndex >= node.stageIndex)
		)
			return undefined;
		edges.keys.add(key);
		return origin;
	};
	const field: Entrants = {
		graph,
		node,
		add,
		ownPlaces: edges.ownPlaces,
		ownsGroup: (drawnGroup(node)?.index ?? 1) === 1,
		seen: new Set(),
		size: 0,
		qualification: false,
	};
	for (const stage of node.stage.tiebreakHistory ?? []) {
		if (!add({ competition: node.ref.competition, stage }))
			return stageError(node, "invalid-stage-ref", { stage });
	}
	for (const source of sourcesOf(stage)) {
		const error = collectSource(field, source);
		if (error) return error;
	}
	return validateField(field);
}

function validateField(field: Entrants): CoreError | undefined {
	const { node, qualification } = field;
	const { stage } = node;
	const size = sizePerGroup(node, field.size);
	if (size === undefined)
		return stageError(node, "invalid-format", { path: "entrants" });
	if (qualification && size !== stage.play.size)
		return stageError(node, "slots-mismatch", {
			actual: size,
			expected: stage.play.size,
		});
	if (size < stage.play.size)
		return stageError(node, "not-enough-teams", {
			needed: stage.play.size,
			available: size,
		});
	if (size > stage.play.size)
		return stageError(node, "invalid-format", { path: "entrants" });

	const pots = drawPots(node);
	const play = stage.play;
	if (play.type === "swiss" && size % 2 !== 0) {
		return stageError(node, "invalid-format", { path: "play.size" });
	}
	if (
		pots !== undefined &&
		(pots > size ||
			(play.type === "groups" && play.seeding === "ranked") ||
			(play.type === "swiss" && pots !== (size % 4 === 0 ? 4 : 2)))
	)
		return stageError(node, "invalid-format", { path: "draw" });
	return undefined;
}

function validateEdges(
	graph: StageGraph,
	deps: Map<string, ReadonlySet<string>>,
): CoreError | undefined {
	const covered = new Set<IncomingPlace>();
	for (const [key, node] of graph.nodes) {
		const edges: Edges = { keys: new Set(), ownPlaces: new Set() };
		const error = collectEdges(graph, node, edges);
		if (error) return error;
		for (const place of edges.ownPlaces) {
			if (covered.has(place)) return stageError(node, "slots-mismatch");
			covered.add(place);
		}
		deps.set(key, edges.keys);
	}
	for (const [competition, places] of graph.incoming) {
		const expected = places.filter((place) => covered.has(place)).length;
		if (expected !== places.length)
			return {
				code: "slots-mismatch",
				params: { competition, actual: places.length, expected },
			};
	}
	const completed = new Set<string>();
	const active = new Set<string>();
	const cycle = (key: string): boolean => {
		if (active.has(key)) return true;
		if (completed.has(key)) return false;
		active.add(key);
		if ([...(deps.get(key) ?? [])].some(cycle)) return true;
		active.delete(key);
		completed.add(key);
		return false;
	};
	for (const [key, node] of graph.nodes) {
		if (cycle(key)) return stageError(node, "invalid-stage-ref");
	}
}

function addStages(
	nodes: Map<string, StageNode>,
	competition: Competition,
	competitionIndex: number,
): CoreError | undefined {
	for (const [stageIndex, stage] of competition.stages.entries()) {
		const ref = { competition: competition.id, stage: stage.id };
		try {
			nodes.set(stageKey(ref), {
				ref,
				stage,
				stageIndex,
				competitionIndex,
				tiebreak: stage.tiebreak ?? competition.tiebreak,
				bracket: bracketFor(stage.play),
			});
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalidFormat(
				`competitions.${competitionIndex}.stages.${stageIndex}.play`,
			);
		}
	}
}

export function buildStageGraph(
	formats: readonly unknown[],
	teams: readonly SeasonTeam[],
): { ok: true; graph: StageGraph } | { ok: false; error: CoreError } {
	const competitions: Competition[] = [];
	const nodes = new Map<string, StageNode>();
	const teamById = new Map(teams.map((team) => [team.id, { ...team }]));
	if (teamById.size !== teams.length)
		return { ok: false, error: invalidFormat("teams") };
	for (const [competitionIndex, raw] of formats.entries()) {
		const result = validateFormat(raw);
		if (!result.ok) return result;
		const competition = result.competition;
		if (competitions.some((c) => c.id === competition.id)) {
			return {
				ok: false,
				error: invalidFormat(`competitions.${competitionIndex}.id`),
			};
		}
		competitions.push(competition);
		const error = addStages(nodes, competition, competitionIndex);
		if (error) return { ok: false, error };
	}
	const allocations = awardRules(competitions, nodes);
	if (allocations.error) return { ok: false, error: allocations.error };
	const seats = eventSeats(competitions, allocations.awards, nodes);
	if ("error" in seats) return { ok: false, error: seats.error };
	const leagues = new Set(
		competitions.filter((c) => c.kind === "league").map((c) => c.id),
	);
	const dependencies = new Map<string, ReadonlySet<string>>();
	const graph: StageGraph = {
		...allocations,
		...seats,
		nodes,
		dependencies,
		teams: teamById,
		leagues,
	};
	const error = validateEdges(graph, dependencies);
	return error ? { ok: false, error } : { ok: true, graph };
}
