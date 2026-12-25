import type { Competition } from "@rift-legends/contracts";
import internationals from "../content/real/internationals.json";
import { buildStageGraph } from "./stage-graph";
import { type StageGraph, sourcesOf, stageKey } from "./stage-model";
import type { Standings } from "./standings";

// A real season whose results are chosen by hand: the table of every stage
// that gives a place at Worlds, and the MSI.

const files = import.meta.glob("../content/real/formats/*.json", {
	eager: true,
	import: "default",
});

/** The packaged formats, leagues first as a season lists them. */
export const realFormats = structuredClone(
	Object.values(files),
) as unknown as Competition[];
realFormats.sort(
	(a, b) =>
		Number(a.kind === "international") - Number(b.kind === "international"),
);

/** The formats of a career from before First Stand gave the MSI's bye (#2035). */
export const fixedByeFormats = realFormats.map((format) => {
	const { seating: _, ...rest } = format;
	return (format.id === "msi" ? rest : format) as Competition;
});

/** The formats of a career from before the MSI gave places (#2032). */
export const earlierFormats = realFormats.map((format) => {
	const { seating: _, ...rest } = format;
	const fourth = format.id === "LCK" || format.id === "LPL";
	return {
		...rest,
		...(fourth && {
			slots: format.slots?.map((slot) =>
				slot.to === "worlds" ? { ...slot, count: 4 } : slot,
			),
		}),
	} as Competition;
});

const teamsOf = (format: Competition) => [
	...new Set(
		format.stages.flatMap((stage) =>
			sourcesOf(stage).flatMap((source) =>
				source.kind === "fixed" ? source.teams : [],
			),
		),
	),
];

/** The teams of each league, best seed first. */
export const clubs = new Map(
	realFormats
		.filter(({ kind }) => kind === "league")
		.map((format) => [format.id, teamsOf(format)]),
);

/** The team of `league` with this seed. */
export const team = (league: string, place: number) => {
	const id = clubs.get(league)?.[place - 1];
	if (!id) throw new Error(`${league} has no team ${place}`);
	return id;
};

/** `LCK1` for the best seed of the LCK. */
export const named = (id: string) => {
	for (const [league, ids] of clubs)
		if (ids.includes(id)) return `${league}${ids.indexOf(id) + 1}`;
	return id;
};

const teams = [...clubs].flatMap(([competition, ids]) =>
	ids.map((id, index) => ({
		id,
		competition,
		region: competition,
		rank: index + 1,
	})),
);

export const buildSeason = (formats: readonly unknown[]) =>
	buildStageGraph(formats, teams);

export function seasonGraph(formats: readonly unknown[] = realFormats) {
	const built = buildSeason(formats);
	if (!built.ok) throw new Error(JSON.stringify(built.error));
	return built.graph;
}

/** A finished stage with `ids` in this order. */
export const finished = (ids: readonly string[]) => ({
	done: true,
	standings: {
		pending: [],
		rows: ids.map((team, index) => ({
			team,
			rank: index + 1,
			seriesWins: 0,
			seriesLosses: 0,
			gameWins: 0,
			gameLosses: 0,
			explanation: { criterion: "none", tied: [], values: {} },
		})),
	} satisfies Standings,
});

export const MSI_FINAL = stageKey({ competition: "msi", stage: "bracket" });

/** The stage of `league` that gives its places at `event`. */
export function lastStage(graph: StageGraph, league: string, event = "worlds") {
	const rule = graph.awards.get(event)?.get(league)?.at(-1);
	if (!rule) throw new Error(`${league} has no place at ${event}`);
	return stageKey(rule.stage);
}

/**
 * The results Worlds waits for. A league named in `tables` finished in that
 * order; the others, in the order of their seeds, the best six in its last
 * stage. Without `msi`, it is still to be played.
 */
export function resultsOf(
	graph: StageGraph,
	msi: readonly string[] | undefined,
	tables: Readonly<Record<string, readonly string[]>> = {},
) {
	const results = new Map(
		[...clubs].map(([league, ids]) => [
			lastStage(graph, league),
			finished(tables[league] ?? ids.slice(0, 6)),
		]),
	);
	if (msi) results.set(MSI_FINAL, finished(msi));
	return results;
}

/** The real MSI of 2026, champion first: who lost their last series later. */
export function realMsi() {
	const { matches } =
		internationals.events.find(({ id }) => id === "msi") ?? {};
	const lastLoss = new Map<string, number>();
	let champion = "";
	for (const [index, match] of (matches ?? []).entries()) {
		const { team1, team2, score1, score2 } = match;
		const [winner, loser] = score1 > score2 ? [team1, team2] : [team2, team1];
		champion = winner;
		lastLoss.set(loser, index);
	}
	const out = [...lastLoss]
		.filter(([team]) => team !== champion)
		.sort(([, a], [, b]) => b - a)
		.map(([team]) => team);
	return [champion, ...out];
}
