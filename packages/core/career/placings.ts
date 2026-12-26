import { stageOrder } from "../competition/calendar-windows";
import { type StageGraph, stageKey } from "../competition/stage-model";
import { max } from "../math/int";
import type { Placing } from "./history";

/** Use the calendar's order, including consecutive league splits whose
 * entrants do not depend on the previous split. Within a competition all
 * dependencies point to earlier nodes (stage-graph.ts, collectEdges). */
function depths(graph: StageGraph, competition: string) {
	const levels = new Map<string, number>();
	for (const { key, node, after } of stageOrder(graph)) {
		if (node.ref.competition !== competition) continue;
		let level = 1;
		for (const parent of after)
			level = max(level, 1 + (levels.get(parent) ?? 0));
		levels.set(key, level);
	}
	return levels;
}

/** Keep each team's furthest finish, then group equal finishes into ranges. */
export function finalPlacings(
	graph: StageGraph,
	rows: readonly Placing[],
	year: number,
	competition: string,
) {
	const depth = depths(graph, competition);
	const ordered = rows
		.filter((r) => r.year === year && r.competition === competition)
		.map((r) => ({ ...r, depth: depth.get(stageKey(r)) ?? 0 }))
		.sort(
			(a, b) =>
				b.depth - a.depth ||
				a.rank - b.rank ||
				(a.team < b.team ? -1 : a.team > b.team ? 1 : 0),
		);
	const seen = new Set<string>();
	const teams = ordered.filter(({ team }) => {
		if (seen.has(team)) return false;
		seen.add(team);
		return true;
	});
	const result: { team: string; from: number; to: number }[] = [];
	for (let i = 0; i < teams.length; ) {
		const first = teams[i];
		let end = i + 1;
		while (
			end < teams.length &&
			teams[end]?.depth === first?.depth &&
			teams[end]?.rank === first?.rank
		)
			end++;
		for (const { team } of teams.slice(i, end))
			result.push({ team, from: i + 1, to: end });
		i = end;
	}
	return result;
}
