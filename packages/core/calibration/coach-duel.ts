import type { AiSettings, MatchContent } from "@rift-legends/contracts";
import { loadRealContent } from "../content/real";
import { viewAdvice } from "../draft/advice";
import { aiTurn } from "../draft/ai-turn";
import { turn } from "../draft/game";
import {
	initialSeries,
	playForResult,
	type SeriesState,
	seriesCommands,
} from "../draft/series";
import { int } from "../rng/helpers";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { Outcome } from "../server/dispatcher";

// How many games a way of drafting is worth (#2256): two teams that differ in
// nothing but their pools and who drafts for them, over many real rosters.

const LEVEL = 70;
/** Leaves the streams of the duels apart from those of the series they play. */
const PAIRS = 0xd0e1;
const GAMES = 0xd0e2;

const real = loadRealContent();
const POOL = real.draft.champions.map((c) => c.id);

/** The real pools and mastery, with every other difference between teams out. */
const even: MatchContent = {
	...real.match,
	players: real.match.players.map((player) => ({
		...player,
		leader: false,
		attributes: Object.fromEntries(
			Object.keys(player.attributes).map((key) => [key, LEVEL]),
		) as typeof player.attributes,
	})),
	teams: real.match.teams.map((team) => ({
		...team,
		chemistry: [],
		adaptation: 50,
		strategy: { tempo: "balanced", objectives: "balanced", risk: "balanced" },
	})),
};

/** Who drafts for a team: a coach, or a coach who takes an assistant's first option. */
export interface Drafter {
	readonly coach: AiSettings;
	/** Whose first advice the coach takes in every ban and pick. */
	readonly advisor?: AiSettings;
}

const balanced = (coachRating: number): Drafter => ({
	coach: { personality: "balanced", coachRating },
});
/** A coach who drafts at the normal level, and one at the hard one. */
export const average = balanced(30);
export const strong = balanced(45);

function accepted<T>(outcome: Outcome<T>): T {
	if (!outcome.ok) throw new Error(JSON.stringify(outcome.error));
	return outcome.state;
}

/** The same content with another coach for `team`. */
const coachedBy = (
	match: MatchContent,
	team: string,
	{ personality, coachRating = 25 }: AiSettings,
): MatchContent => ({
	...match,
	teams: match.teams.map((t) =>
		t.id === team
			? { ...t, coach: { name: "c", personality, rating: coachRating } }
			: t,
	),
});

/** The ban or pick that a coach with `settings` advises first. */
function followAdvice(
	state: SeriesState,
	team: string,
	settings: AiSettings,
): SeriesState {
	const match = coachedBy(state.match as MatchContent, team, settings);
	const advice = viewAdvice({ ...state, match });
	if (!("options" in advice)) throw new Error("no advice");
	const champion = advice.options[0]?.champion as string;
	return accepted(
		seriesCommands[`draft.${advice.action}`](state, { team, champion }),
	);
}

type Duel = readonly [Drafter, Drafter];

/** One draft between `teams`, each with its own drafter. */
function draft(teams: readonly [string, string], duel: Duel, seed: number) {
	const [one, rival] = duel;
	const match = coachedBy(
		coachedBy(even, teams[0], one.coach),
		teams[1],
		rival.coach,
	);
	const advised = duel.findIndex((drafter) => drafter.advisor !== undefined);
	const advisor = duel[advised]?.advisor;
	let state = accepted(
		seriesCommands["series.start"](
			{
				...initialSeries,
				content: real.draft,
				match,
			},
			{
				teams: [...teams],
				format: "bo1",
				fearless: "hard",
				timer: false,
				pool: POOL,
				seed,
				ai: [advised === 0 ? null : "coach", advised === 1 ? null : "coach"],
			},
		),
	);
	while (state.phase === "side" || state.phase === "draft") {
		const next = state.draft && turn(state.draft);
		const team = next?.team ?? state.chooser;
		const mine = advised >= 0 && team === teams[advised];
		const asks = mine && (next?.action === "ban" || next?.action === "pick");
		state = asks
			? followAdvice(state, team as string, advisor as AiSettings)
			: accepted(aiTurn(state, mine ? { coach: true } : {}));
	}
	return state;
}

/** Games `teams[0]` wins of `count` played from the same draft. */
function winsOf(state: SeriesState, count: number, seed: number) {
	const { config } = state;
	if (!config) throw new Error("no series");
	let wins = 0;
	for (let game = 0; game < count; game++) {
		const reseeded = {
			...state,
			config: { ...config, seed: deriveSeed(seed, GAMES, game) },
		};
		const { outcomes } = accepted(playForResult(reseeded, {}));
		if (outcomes.at(-1)?.winner === config.teams[0]) wins++;
	}
	return wins;
}

interface Sample {
	/** First pair of the block, so a long sample can be played in several. */
	readonly from: number;
	readonly pairs: number;
	/** Games from each draft; a pair drafts twice. */
	readonly games: number;
}

/**
 * Games that `one` wins against `rival`, of the 2 × `pairs` × `games` played.
 * Each pair of teams is drafted twice, with the drafters swapped, so the pools
 * cancel out.
 */
export function gamesWon(
	one: Drafter,
	rival: Drafter,
	{ from, pairs, games }: Sample,
): number {
	const ids = even.teams.map((team) => team.id);
	let wins = 0;
	for (let seed = from; seed < from + pairs; seed++) {
		const rng = createRng(deriveSeed(seed, PAIRS));
		const a = int(rng, 0, ids.length - 1);
		const b = (a + int(rng, 1, ids.length - 1)) % ids.length;
		const teams = [ids[a] as string, ids[b] as string] as const;
		wins += winsOf(draft(teams, [one, rival], seed), games, seed);
		wins += games - winsOf(draft(teams, [rival, one], seed), games, seed);
	}
	return wins;
}
