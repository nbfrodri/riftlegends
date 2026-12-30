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
import { idiv } from "../math/int";
import { metaTiers, patchZero } from "../meta/power";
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
const { champions } = real.draft;
const TIERS = metaTiers(patchZero(champions), champions);
const POOL = champions.map((c) => c.id);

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
	/** Rating of the assistant whose first advice the coach always follows. */
	readonly advisor?: number;
}

function accepted<T>(outcome: Outcome<T>): T {
	if (!outcome.ok) throw new Error(JSON.stringify(outcome.error));
	return outcome.state;
}

/** The ban or pick of `team` that the first advice says. */
function followAdvice(state: SeriesState, rating: number): SeriesState {
	const advice = viewAdvice(state, {
		assistant: { name: "assistant", level: 2 * rating },
		rating,
		tiers: TIERS,
	});
	if (!("options" in advice)) throw new Error("no advice");
	const { team, action, options } = advice;
	const champion = options[0]?.champion as string;
	return accepted(seriesCommands[`draft.${action}`](state, { team, champion }));
}

type Duel = readonly [Drafter, Drafter];

/** One draft between `teams`, each with its own drafter. */
function draft(teams: readonly [string, string], duel: Duel, seed: number) {
	const advised = duel.findIndex((drafter) => drafter.advisor !== undefined);
	let state = accepted(
		seriesCommands["series.start"](
			{
				...initialSeries,
				content: real.draft,
				match: withCoaches(teams, duel),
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
			? followAdvice(state, duel[advised]?.advisor as number)
			: accepted(aiTurn(state, mine ? { coach: true } : {}));
	}
	return state;
}

const withCoaches = (
	teams: readonly [string, string],
	duel: Duel,
): MatchContent => ({
	...even,
	teams: even.teams.map((team) => {
		const drafter = duel[teams.indexOf(team.id)];
		if (!drafter) return team;
		const { personality, coachRating = 25 } = drafter.coach;
		return { ...team, coach: { name: "c", personality, rating: coachRating } };
	}),
});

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

/**
 * Games of 10,000 that `one` wins against `rival`. Each pair of teams is
 * drafted twice, with the drafters swapped, so the pools cancel out.
 */
export function gamesWon(
	one: Drafter,
	rival: Drafter,
	{ pairs, games }: { readonly pairs: number; readonly games: number },
): number {
	const ids = even.teams.map((team) => team.id);
	let wins = 0;
	for (let seed = 0; seed < pairs; seed++) {
		const rng = createRng(deriveSeed(seed, PAIRS));
		const a = int(rng, 0, ids.length - 1);
		const b = (a + int(rng, 1, ids.length - 1)) % ids.length;
		const teams = [ids[a] as string, ids[b] as string] as const;
		wins += winsOf(draft(teams, [one, rival], seed), games, seed);
		wins += games - winsOf(draft(teams, [rival, one], seed), games, seed);
	}
	return idiv(wins * 10_000, 2 * pairs * games);
}
