import { type AiContent, ROLES } from "@rift-legends/contracts";
import { indexContent, playedPairs } from "../content/content-index";
import { draftStateWith } from "../draft";
import { aiStep, resultStep } from "../draft/ai-step";
import { fail } from "../draft/outcome";
import {
	type LoadedContent,
	type MaplessSeries,
	type SeriesState,
	seriesCommands,
} from "../draft/series";
import type { SeriesStage } from "../match/mental";
import type { Emitted, Outcome } from "../server/dispatcher";
import { lineupPairs, type PairValues } from "./chemistry";

/** Apply the same chemistry rule to current and recorded lineups. Always
 * start with the copied pairs so a return or replay can recover a pair. */
export function lineupContent(
	original: LoadedContent,
	players: AiContent["players"],
	pairs?: PairValues,
	newPairs = true,
) {
	const content = { ...original.content, players };
	const { rosters } = indexContent(content);
	const teams = original.match.teams.map((team) => ({
		...team,
		chemistry: pairs
			? lineupPairs(rosters.get(team.id), pairs, newPairs)
			: playedPairs(team.chemistry, rosters.get(team.id)?.values() ?? []),
	}));
	return { content, match: { ...original.match, teams } };
}

export type Fearless = "hard" | "soft" | "off";

export interface SeasonFixture {
	readonly id: string;
	readonly teams: readonly [string, string];
	readonly round: number;
	readonly bestOf: 1 | 3 | 5;
	readonly priority: string;
	/** Set in a bracket, where the better seed has game 1's priority (#1297). */
	readonly priorityBy?: "seed" | undefined;
	readonly groupPoints?: number | undefined;
	readonly tiebreaker?: boolean;
	/** In a Swiss round, the constraints relaxed to pair it. */
	readonly relaxed?: readonly ("region" | "rematch")[];
}

/**
 * The series of a fixture as the season starts it. A `human` team is played by
 * the user; the other one, and both when it is absent, by the coach AI.
 */
export function startSeasonSeries(
	{ content, match }: LoadedContent,
	fixture: SeasonFixture,
	seed: number,
	options: {
		readonly fearless: Fearless;
		readonly human?: string | undefined;
		readonly timer?: boolean;
		readonly stage: SeriesStage;
	},
) {
	// A departure can leave a role without even a substitute. Neither the
	// user nor the AI can start a series the match would be unable to play.
	const { rosters } = indexContent(content);
	if (fixture.teams.some((team) => rosters.get(team)?.size !== ROLES.length))
		return fail("invalid-format", { path: "teams" });
	return seriesCommands["series.start"](draftStateWith(content, match), {
		teams: fixture.teams,
		format: `bo${fixture.bestOf}`,
		seed,
		priority: fixture.priority,
		...(fixture.priorityBy ? { priorityBy: fixture.priorityBy } : {}),
		fearless: options.fearless,
		timer: options.timer ?? false,
		pool: content.champions.map(({ id }) => id),
		ai: fixture.teams.map((team) =>
			team === options.human ? null : "coach",
		) as ["coach" | null, "coach" | null],
		stage: options.stage,
	});
}

/** Winner, score and the result the standings take, from a finished series. */
export function seriesResult(
	fixture: SeasonFixture,
	state: Pick<SeriesState, "wins">,
	facts: readonly Emitted[],
) {
	const [a, b] = fixture.teams;
	const [winsA, winsB] = state.wins;
	const winner = winsA > winsB ? a : b;
	const winnerSeconds = facts.reduce(
		(total, fact) =>
			fact.type === "match.ended" &&
			fact.winner === winner &&
			typeof fact.duration === "number"
				? total + fact.duration
				: total,
		0,
	);
	return {
		winner,
		score: state.wins,
		result: {
			a,
			b,
			winsA,
			winsB,
			winnerSeconds,
			groupPoints: fixture.groupPoints ?? 1,
		},
	};
}

/**
 * What an AI series leaves out of its facts: the timeline, one `match.event`
 * per event, which is played again on demand (plan 13, P3), and the breakdown
 * of each decision of its AI, which nobody reads. The seed gives both again.
 */
const LEFT_OUT = new Set(["match.event", "ai.decided", "ai.sideDecided"]);

/** The facts an AI series keeps, without the pool it starts from (#1750). */
const compact = (facts: readonly Emitted[]) =>
	facts.flatMap((fact): Emitted[] => {
		if (LEFT_OUT.has(fact.type)) return [];
		if (fact.type !== "series.started") return [fact];
		const { pool: _, ...started } = fact;
		return [started];
	});

/**
 * Plays a started series to its end, one `step` at a time. Its facts are the
 * compact ones: the draft, `match.started` and `match.ended`.
 */
function playToEnd<S extends MaplessSeries>(
	fixture: SeasonFixture,
	started: Outcome<S>,
	step: (state: S) => Outcome<S>,
) {
	if (!started.ok) return started;
	let state = started.state;
	const facts = compact(started.facts);
	while (state.phase !== "over") {
		const next = step(state);
		if (!next.ok) return next;
		facts.push(...compact(next.facts));
		state = next.state;
	}
	return {
		ok: true as const,
		facts,
		state,
		...seriesResult(fixture, state, facts),
	};
}

/**
 * Plays a whole series AI against AI to show it: its final state keeps every
 * game whole, timeline and map included.
 */
export const playSeasonSeries = (
	content: LoadedContent,
	fixture: SeasonFixture,
	seed: number,
	fearless: Fearless,
	stage: SeriesStage,
) =>
	playToEnd(
		fixture,
		startSeasonSeries(content, fixture, seed, { fearless, stage }),
		aiStep,
	);

/**
 * The same series for its record, which keeps no timeline: only its facts and
 * its result, without capturing its maps (#1751). `playSeasonSeries` plays it
 * again when someone opens it.
 */
export function simulateSeasonSeries(
	...[content, fixture, seed, fearless, stage]: Parameters<
		typeof playSeasonSeries
	>
) {
	const started: Outcome<MaplessSeries> = startSeasonSeries(
		content,
		fixture,
		seed,
		{ fearless, stage },
	);
	const played = playToEnd(fixture, started, resultStep);
	if (!played.ok) return played;
	const { state: _, ...result } = played;
	return result;
}
