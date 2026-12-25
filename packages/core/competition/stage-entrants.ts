import type { CoreError } from "@rift-legends/contracts";
import {
	type IncomingPlace,
	type StageGraph,
	type StageNode,
	type StageRef,
	selectedPlaces,
	sourceRef,
	type sourcesOf,
	stageError,
} from "./stage-model";

type Source = ReturnType<typeof sourcesOf>[number];

export interface Entrants {
	readonly graph: StageGraph;
	readonly node: StageNode;
	readonly add: (ref: StageRef) => StageNode | undefined;
	readonly ownPlaces: Set<IncomingPlace>;
	readonly ownsGroup: boolean;
	readonly seen: Set<string>;
	size: number;
	qualification: boolean;
}

function record(
	field: Entrants,
	parts: readonly unknown[],
): CoreError | undefined {
	const key = JSON.stringify(parts);
	if (field.seen.has(key))
		return stageError(field.node, "invalid-format", { path: "entrants" });
	field.seen.add(key);
	field.size++;
}

function collectStanding(
	field: Entrants,
	source: Extract<Source, { kind: "standing" }>,
	ref: StageRef,
	origin: StageNode,
): CoreError | undefined {
	const { play } = origin.stage;
	if (
		source.group &&
		(play.type !== "groups" ||
			play.seeding !== "cross" ||
			play.count !== 2 ||
			play.size % 2 !== 0)
	)
		return stageError(field.node, "invalid-format", { path: "entrants" });
	const available = source.group ? play.size / 2 : play.size;
	if (source.to > available)
		return stageError(field.node, "not-enough-teams", {
			needed: source.to,
			available,
		});
	for (let rank = source.from; rank <= source.to; rank++) {
		const error = record(field, [ref, source.group, rank]);
		if (error) return error;
	}
}

/** Any league can take any seat that follows a result: the stage waits for all. */
function addSeating({ graph, node, add }: Entrants): boolean {
	const event = node.ref.competition;
	const seating = graph.seatings?.get(event);
	if (!seating) return true;
	const { competition, stage } = seating;
	const rules = [...(graph.awards.get(event)?.values() ?? [])].flat();
	return [{ competition, stage }, ...rules.map((rule) => rule.stage)].every(
		add,
	);
}

function collectPlaces(
	field: Entrants,
	source: Extract<Source, { kind: "qualified" | "pots" }>,
): CoreError | undefined {
	const { graph, node, ownPlaces } = field;
	field.qualification = true;
	const places = selectedPlaces(graph, node, source);
	if (!places) return stageError(node, "slots-mismatch");
	const awards = graph.awards.get(node.ref.competition);
	if (!addSeating(field)) return stageError(node, "invalid-stage-ref");
	for (const place of places) {
		if (ownPlaces.has(place)) return stageError(node, "slots-mismatch");
		if (field.ownsGroup) ownPlaces.add(place);
		field.size++;
		for (const rule of awards?.get(place.league) ?? []) {
			if (rule.firstPlace <= place.place && !field.add(rule.stage))
				return stageError(node, "invalid-stage-ref");
		}
	}
}

export function collectSource(
	field: Entrants,
	source: Source,
): CoreError | undefined {
	const { graph, node } = field;
	if (source.kind === "fixed") {
		for (const id of source.teams) {
			if (!graph.teams.has(id))
				return stageError(node, "invalid-format", { path: "entrants" });
			const error = record(field, ["team", id]);
			if (error) return error;
		}
		return undefined;
	}
	if (source.kind === "qualified" || source.kind === "pots")
		return collectPlaces(field, source);

	const ref = sourceRef(source, node);
	const origin = field.add(ref);
	if (!origin) return stageError(node, "invalid-stage-ref");
	if (source.kind === "standing")
		return collectStanding(field, source, ref, origin);
	if (!origin.bracket?.matches.some((m) => m.id === source.match))
		return stageError(node, "invalid-stage-ref", { match: source.match });
	return record(field, [ref, source.match, source.result]);
}
