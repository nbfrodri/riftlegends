import type { RunningSeason } from "./handlers";
import { awardPlaces } from "./qualification";
import { leagueRules } from "./region-seats";
import { type StageRef, sourceRef, sourcesOf, stageKey } from "./stage-model";
import type { Standings } from "./standings";

// Where each place of a stage's table leads («Destino», plan 31, U3).

/** The ranks as ranges of neighbours: 1, 2, 3 and 8 are 1–3 and 8–8. */
function rangesOf(ranks: readonly number[]) {
	const ranges: { from: number; to: number }[] = [];
	for (const rank of [...ranks].sort((a, b) => a - b)) {
		const range = ranges.at(-1);
		if (range && rank === range.to + 1) range.to = rank;
		else ranges.push({ from: rank, to: rank });
	}
	return ranges;
}

/**
 * The places of the table that lead to `event`, by the award itself with the
 * table as it stands, so the MSI champion shows its place wherever it is. While
 * an earlier rule of the league is still open, the places its rules name.
 */
function eventRanges(
	{ graph, outcomes }: Pick<RunningSeason, "graph" | "outcomes">,
	event: string,
	ref: StageRef,
	rows: Standings["rows"],
) {
	const rules = leagueRules(graph, event, ref.competition, outcomes).filter(
		({ slot, stage }) => slot.rule !== "points" && stage.stage === ref.stage,
	);
	const last = rules.at(-1);
	if (!last) return [];
	const key = stageKey(ref);
	const standings = { rows, pending: [] };
	const awarded = awardPlaces(
		graph,
		event,
		ref.competition,
		last.firstPlace + last.slot.count - 1,
		new Map(outcomes).set(key, { ...outcomes.get(key), standings }),
	);
	if ("pending" in awarded)
		return rules.map(({ slot }) => ({ from: 1, to: slot.count }));
	const going = new Set([...awarded.places.values()].map(({ team }) => team));
	return rangesOf(
		rows.filter(({ team }) => going.has(team)).map(({ rank }) => rank),
	);
}

/**
 * Where the places of a stage lead: the later stages that take teams by their
 * place, read from the formats, then the international events its table gives
 * places at. A season-points slot reads no single table and is left out.
 */
export function stageDestinations(
	season: Pick<RunningSeason, "graph" | "outcomes">,
	ref: StageRef,
	rows: Standings["rows"],
) {
	const { graph } = season;
	const key = stageKey(ref);
	const stages = [...graph.nodes.values()].flatMap((next) =>
		sourcesOf(next.stage).flatMap((source) =>
			source.kind === "standing" && stageKey(sourceRef(source, next)) === key
				? [
						{
							from: source.from,
							to: source.to,
							...next.ref,
							...(source.group && { group: source.group }),
						},
					]
				: [],
		),
	);
	const events = [...graph.awards.keys()].flatMap((competition) =>
		eventRanges(season, competition, ref, rows).map((range) => ({
			...range,
			competition,
		})),
	);
	return [...stages, ...events];
}
