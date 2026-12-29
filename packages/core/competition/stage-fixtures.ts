import { max, min } from "../math/int";
import { shuffle } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { Emitted } from "../server/dispatcher";
import type { BracketState } from "./bracket-state";
import { type FixtureSlot, stageFixtures } from "./calendar-fixtures";
import type { StageOutcomes } from "./qualification";
import { drawGame1Priority } from "./round-robin";
import type { SeasonFixture } from "./season-series";
import type { Played } from "./season-tables";
import type { StageGraph, StageNode } from "./stage-model";
import { pairSwissRound, type SwissTeam, swissFixtureId } from "./swiss";
import type { Fixture } from "./tiebreak";

/** A stage of the season being played, and what its draws depend on. */
export interface StageRun {
	readonly graph: StageGraph;
	readonly node: StageNode;
	readonly outcomes: StageOutcomes;
	readonly seed: number;
	readonly year: number;
}

interface NextFixtures {
	readonly fixtures: readonly SeasonFixture[];
	readonly paired?: Emitted;
}

const TIEBREAK_DRAW_ROUND = 0xfffffffc;

const scopeOf = ({ node, year }: StageRun) => ({
	competition: node.competitionIndex,
	stage: node.stageIndex,
	season: year,
});

function game1Priority(
	stage: StageRun,
	[a, b]: readonly [string, string],
	round: number,
	index: number,
) {
	const scope = { ...scopeOf(stage), round };
	return drawGame1Priority(stage.seed, scope, [{ a, b }], index)[0] ?? a;
}

function swissFixtures(
	stage: StageRun,
	teams: readonly SwissTeam[],
	played: readonly Played[],
): NextFixtures {
	const { node, seed } = stage;
	const play = node.stage.play;
	if (play.type !== "swiss") return { fixtures: [] };
	const byRound = new Map<number, { winner: string; loser: string }[]>();
	for (const { fixture, winner } of played) {
		if (fixture.tiebreaker) continue;
		const round = byRound.get(fixture.round) ?? [];
		const [a, b] = fixture.teams;
		round.push({ winner, loser: a === winner ? b : a });
		byRound.set(fixture.round, round);
	}
	const rules = {
		...play,
		maxRounds: min(
			play.maxRounds ?? play.wins + play.losses - 1,
			play.wins + play.losses - 1,
		),
	};
	const pairing = pairSwissRound(
		teams,
		[...byRound.values()],
		rules,
		seed,
		scopeOf(stage),
	);
	if (!pairing) return { fixtures: [] };
	const { round, pairings } = pairing;
	const relaxed = pairing.relaxed.filter((rule) => rule !== "record");
	return {
		fixtures: pairings.map(({ a, b, bestOf, priority }, index) => ({
			id: swissFixtureId(round, index + 1),
			teams: [a, b],
			round,
			bestOf: bestOf as SeasonFixture["bestOf"],
			priority,
			...(relaxed.length > 0 && { relaxed }),
		})),
		paired: {
			type: "competition.paired",
			...node.ref,
			round,
			pairs: pairings.map(({ a, b }) => [a, b]),
			relaxed,
		},
	};
}

const bracketFixtures = ({ matches }: BracketState) =>
	matches.flatMap(
		({ id, teamA, teamB, round, bestOf, priority, status }): SeasonFixture[] =>
			status === "ready" && teamA !== null && teamB !== null && priority
				? [
						{
							id,
							teams: [teamA, teamB],
							round,
							bestOf,
							priority: priority.team,
							priorityBy: "seed",
						},
					]
				: [],
	);

/** The series left of a stage that knows them all from the start. */
function scheduledFixtures(
	stage: StageRun,
	registered: ReadonlySet<string>,
	stageBestOf: SeasonFixture["bestOf"],
) {
	const { graph, node, outcomes, seed, year } = stage;
	const slots = stageFixtures(graph, node, outcomes, seed, year).fixtures ?? [];
	return slots.flatMap((slot): SeasonFixture[] => {
		const [a, b] = slot.teams;
		if (registered.has(slot.id) || a === null || b === null) return [];
		const [, round, index] = slot.id.split("-");
		return [
			{
				id: slot.id,
				teams: [a, b],
				round: Number(round),
				bestOf: slot.bestOf ?? stageBestOf,
				priority: game1Priority(
					stage,
					[a, b],
					Number(round),
					Number(index) - 1,
				),
				groupPoints: slot.groupPoints,
			},
		];
	});
}

/** The series a stage can play next, without its tiebreakers. */
export function nextFixtures(
	stage: StageRun,
	entrants: readonly SwissTeam[],
	played: readonly Played[],
	previous: readonly SeasonFixture[],
	bracket: BracketState | undefined,
): NextFixtures {
	if (bracket) return { fixtures: bracketFixtures(bracket) };
	const registered = new Set(played.map(({ fixture }) => fixture.id));
	const { play } = stage.node.stage;
	switch (play.type) {
		case "swiss": {
			const left = previous.filter(
				({ id, tiebreaker }) => !tiebreaker && !registered.has(id),
			);
			return left.length
				? { fixtures: left }
				: swissFixtures(stage, entrants, played);
		}
		case "roundRobin":
			return { fixtures: scheduledFixtures(stage, registered, play.bestOf) };
		case "groups":
			return {
				fixtures: scheduledFixtures(stage, registered, play.inner.bestOf),
			};
		default:
			return { fixtures: [] };
	}
}

/**
 * The series that settle the ties of `pending`, in a drawn order. `ties` keeps
 * the ones already announced, so a pair always plays under the same id, after
 * every `calendar` series of the stage already played.
 */
export function tiebreakerFixtures(
	stage: StageRun,
	played: readonly Played[],
	pending: readonly Fixture[],
	announced: readonly FixtureSlot[],
	calendar: readonly string[],
	bestOf: SeasonFixture["bestOf"],
): { fixtures: SeasonFixture[]; ties: FixtureSlot[] } {
	const ties = [...announced];
	const { competition, season, stage: stageIndex } = scopeOf(stage);
	const round =
		1 +
		played.reduce(
			(last, { fixture }) =>
				fixture.tiebreaker ? last : max(last, fixture.round),
			0,
		);
	const rng = createRng(
		deriveSeed(
			stage.seed,
			SCOPES.schedule,
			competition,
			season,
			stageIndex,
			TIEBREAK_DRAW_ROUND,
		),
	);
	const registered = new Set(played.map(({ fixture }) => fixture.id));
	const after = calendar.filter(
		(id) => !id.startsWith("tie-") && registered.has(id),
	);
	const fixtures = shuffle(rng, pending).map(({ a, b }): SeasonFixture => {
		let index = ties.findIndex(
			({ teams }) => teams.includes(a) && teams.includes(b),
		);
		if (index < 0) {
			index = ties.length;
			ties.push({
				id: `tie-${index}`,
				teams: [a, b],
				entrants: [a, b],
				after,
				bestOf,
			});
		}
		return {
			id: `tie-${index}`,
			teams: [a, b],
			round,
			bestOf,
			priority: game1Priority(stage, [a, b], TIEBREAK_DRAW_ROUND, index),
			tiebreaker: true,
		};
	});
	return { fixtures, ties };
}
