import type { CoreError } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import { resolveBracket } from "./bracket-state";
import type { CalendarStage } from "./calendar";
import type { FixtureSlot } from "./calendar-fixtures";
import {
	drawnPlaceKey,
	type StageOutcome,
	type StageOutcomes,
} from "./qualification";
import { resolveStage } from "./season";
import type { SeasonFixture } from "./season-series";
import { type Played, stageTables } from "./season-tables";
import type { StageDraw } from "./stage-draw";
import {
	nextFixtures,
	type StageRun,
	tiebreakerFixtures,
} from "./stage-fixtures";
import type { StageGraph, StageNode } from "./stage-model";

export interface StageProgress extends StageOutcome {
	readonly played: readonly Played[];
	readonly fixtures: readonly SeasonFixture[];
	readonly standings: NonNullable<StageOutcome["standings"]>;
	readonly ties: readonly FixtureSlot[];
	readonly done: boolean;
	/** The draw of the stage, for its view (SO15, #648) and its later days (#1927). */
	readonly draw?: StageDraw;
}

export function advanceStage(
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
	calendar: CalendarStage,
	previous: StageProgress | undefined,
	played: readonly Played[],
	seed: number,
	year: number,
	tiebreakerBestOf: SeasonFixture["bestOf"],
): {
	progress?: StageProgress;
	drawn?: Emitted;
	paired?: Emitted;
	error?: CoreError;
} {
	const resolved = resolveStage(
		graph,
		node.ref,
		outcomes,
		seed,
		year,
		previous?.draw,
	);
	if (resolved.status === "pending") return {};
	if (resolved.status === "error") return { error: resolved.error };
	// Announced once, when the stage first knows its teams (SO14).
	const drawn: Emitted | undefined =
		!previous && resolved.draw
			? { type: "competition.drawn", ...node.ref, ...resolved.draw }
			: undefined;
	const entrants = resolved.entrants.map(({ team: id, league, region }) => ({
		id,
		league,
		region,
	}));
	const bracket =
		node.bracket &&
		resolveBracket(
			node.bracket,
			entrants.map(({ id }) => id),
			Object.fromEntries(
				played.map(({ fixture, winner }) => [fixture.id, winner]),
			),
		);
	const stage: StageRun = { graph, node, outcomes, seed, year };
	const { fixtures, paired } = nextFixtures(
		stage,
		entrants,
		played,
		previous?.fixtures ?? [],
		bracket,
	);
	const final = bracket ? bracket.champion !== null : fixtures.length === 0;
	const tables = stageTables(
		graph,
		node,
		outcomes,
		entrants,
		resolved.groups,
		played,
		seed,
		year,
		final,
		bracket,
		// A drawn bracket places same-round ties by pot and standing (#1299).
		resolved.draw && drawnPlaceKey(resolved.draw.tiers, resolved.entrants),
		previous?.ties.length ? previous : undefined,
	);
	const announced = previous?.ties ?? [];
	const tiebreakers = tables.pending.length
		? tiebreakerFixtures(
				stage,
				played,
				tables.pending,
				announced,
				calendar.series.map(({ id }) => localFixtureId(id)),
				tiebreakerBestOf,
			)
		: { fixtures: [], ties: announced };
	return {
		progress: {
			...tables,
			played,
			fixtures: [...fixtures, ...tiebreakers.fixtures],
			ties: tiebreakers.ties,
			done: final && !tables.pending.length,
			...(resolved.draw && { draw: resolved.draw }),
		},
		...(drawn && { drawn }),
		...(paired && { paired }),
	};
}

export const localFixtureId = (id: string): string =>
	(JSON.parse(id) as [string, string, string])[2];

export function isUnusedReservation(
	stage: StageProgress | undefined,
	id: string,
) {
	if (!stage) return false;
	if (stage.done) return !stage.played.some(({ fixture }) => fixture.id === id);
	if (
		stage.bracket?.matches.some(
			(match) => match.id === id && match.status === "skipped",
		)
	)
		return true;
	const swiss = stage.fixtures.find((fixture) =>
		fixture.id.startsWith("swiss-"),
	);
	if (!id.startsWith("swiss-")) return false;
	if (!swiss && stage.ties.length === 0) return false;
	return (
		(!swiss || Number(id.split("-")[1]) <= swiss.round) &&
		!stage.fixtures.some((fixture) => fixture.id === id) &&
		!stage.played.some(({ fixture }) => fixture.id === id)
	);
}
