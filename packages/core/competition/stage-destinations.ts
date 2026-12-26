import { max } from "../math/int";
import type { RunningSeason } from "./handlers";
import { awardPlaces } from "./qualification";
import {
	extraPlaceOf,
	type LeagueRule,
	leagueRules,
	withExtraPlace,
} from "./region-seats";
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

type Season = Pick<RunningSeason, "graph" | "outcomes">;
type Rows = Standings["rows"];

/**
 * The places of the table that lead to `event` by `rules`, by the award itself
 * with the table as it stands, so the MSI champion shows its place wherever it
 * is. Without a table, or while an earlier rule of the league is still open,
 * the places the rules name.
 */
function eventRanks(
	{ graph, outcomes }: Season,
	event: string,
	ref: StageRef,
	rows: Rows,
	rules: readonly LeagueRule[],
) {
	const own = rules.filter(
		({ slot, stage }) => slot.rule !== "points" && stage.stage === ref.stage,
	);
	const last = own.at(-1);
	if (!last) return [];
	const key = stageKey(ref);
	const standings = { rows, pending: [] };
	const awarded = awardPlaces(
		graph,
		event,
		ref.competition,
		last.firstPlace + last.slot.count - 1,
		new Map(outcomes).set(key, { ...outcomes.get(key), standings }),
		rules,
	);
	if (!rows.length || "pending" in awarded) {
		const count = own.reduce((most, { slot }) => max(most, slot.count), 0);
		return Array.from({ length: count }, (_, index) => index + 1);
	}
	const going = new Set([...awarded.places.values()].map(({ team }) => team));
	return rows.filter(({ team }) => going.has(team)).map(({ rank }) => rank);
}

/**
 * The same as ranges, the extra place the league won or can still win on its
 * own: the one its table would not give without it.
 */
function eventRanges(season: Season, event: string, ref: StageRef, rows: Rows) {
	const { graph, outcomes } = season;
	const league = ref.competition;
	const fixed = graph.awards.get(event)?.get(league) ?? [];
	const ranksBy = (rules: readonly LeagueRule[]) =>
		eventRanks(season, event, ref, rows, rules);
	const own = ranksBy(fixed);
	const extra = extraPlaceOf(graph, event, league, outcomes);
	if (!extra) return rangesOf(own);
	// The champion keeps its place wherever it ends, which no table tells yet.
	const open = extra.won?.champion && !rows.length;
	const told = open ? { ...extra, won: { ...extra.won, open } } : extra;
	const all = ranksBy(
		extra.won
			? leagueRules(graph, event, league, outcomes)
			: withExtraPlace(fixed),
	);
	return [
		...rangesOf(own),
		...rangesOf(all.filter((rank) => !own.includes(rank))).map((range) => ({
			...range,
			extra: told,
		})),
	];
}

/**
 * Where the places of a stage lead: the later stages that take teams by their
 * place, read from the formats, then the international events its table gives
 * places at. A season-points slot reads no single table and is left out.
 */
export function stageDestinations(season: Season, ref: StageRef, rows: Rows) {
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
