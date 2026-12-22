import { type AiContent, ROLES } from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { draftStateWith } from "../draft";
import { aiTurn } from "../draft/ai-turn";
import { fail } from "../draft/outcome";
import {
	type LoadedContent,
	type SeriesState,
	seriesCommands,
} from "../draft/series";
import type { SeriesStage } from "../match/mental";
import type { Emitted } from "../server/dispatcher";

/** Apply the same chemistry rule to current and recorded lineups. Always
 * start with the copied pairs so a return or replay can recover a pair. */
export function lineupContent(
	original: LoadedContent,
	players: AiContent["players"],
) {
	const content = { ...original.content, players };
	const { rosters } = indexContent(content);
	const teams = original.match.teams.map((team) => {
		const lineup = rosters.get(team.id);
		const ids = new Set(Array.from(lineup?.values() ?? [], (p) => p.id));
		const chemistry = team.chemistry.filter(
			({ a, b }) => ids.has(a) && ids.has(b),
		);
		return { ...team, chemistry };
	});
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
	state: SeriesState,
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
 * The timeline of a game: one `match.event` per event. An AI series leaves it
 * out of its facts and plays it again on demand (plan 13, P3).
 */
const isTimeline = (fact: Emitted) => fact.type === "match.event";

/**
 * Plays a whole series AI against AI. Its facts are the compact ones (draft,
 * `match.started` and `match.ended`, without the timeline); its final state
 * keeps every game whole, timeline and map included.
 */
export function playSeasonSeries(
	content: LoadedContent,
	fixture: SeasonFixture,
	seed: number,
	fearless: Fearless,
	stage: SeriesStage,
) {
	const started = startSeasonSeries(content, fixture, seed, {
		fearless,
		stage,
	});
	if (!started.ok) return started;
	let state = started.state;
	const facts: Emitted[] = [...started.facts];
	while (state.phase !== "over") {
		const step =
			state.phase === "result"
				? seriesCommands["match.play"](state, {})
				: aiTurn(state, {});
		if (!step.ok) return step;
		facts.push(...step.facts.filter((fact) => !isTimeline(fact)));
		state = step.state;
	}
	return {
		ok: true as const,
		facts,
		state,
		...seriesResult(fixture, state, facts),
	};
}
