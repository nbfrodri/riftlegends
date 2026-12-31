import type { AiContent, AiSettings } from "@rift-legends/contracts";
import {
	chooseRanked,
	type Decision,
	DIFFICULTY,
	difficultyOf,
	rankedCount,
	type Scored,
	topIndices,
	topRanked,
	type Weighed,
	type Weights,
	weightedTotal,
} from "../ai/choose";
import { banScores } from "../ai/components/ban";
import { planOf } from "../ai/components/map-side";
import { pickScorer } from "../ai/components/pick";
import { type AiContext, nonzeroComponents } from "../ai/context";
import { withCrossings } from "../ai/crossings";
import { lookahead, type Reply } from "../ai/lookahead";
import { PROFILES, weightsFor } from "../ai/profiles";
import type { DraftAction, Order } from "../draft-rules/order";
import { type Fixed, mul, SCALE } from "../math/fixed";
import type { ByRole } from "../meta/power";
import type { Tier } from "../meta/tiers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { GameDraft, Turn } from "./game";
import { openTo } from "./open-to";
import { humanTeam, other, WINS_NEEDED } from "./outcome";
import {
	availabilityInput,
	type SeriesConfig,
	type SeriesState,
} from "./series";

// What the AI of a team decides in its ban or pick, without applying it:
// `draft.ai` plays it (plan 07) and `draft.advice` only shows it (plan 59).

const LOOKAHEAD_SHORTLIST = 5;
/** What a team without a coach in the content plays with (plan 09, Q2). */
const DEFAULT_AI: AiSettings = {
	personality: "balanced",
	difficulty: "normal",
};

/** The AI the coach of `team` gives, whoever drafts for it. */
export const coachSettings = (state: SeriesState, team: string): AiSettings => {
	const coach = state.match?.teams.find((t) => t.id === team)?.coach;
	return coach
		? { personality: coach.personality, coachRating: coach.rating }
		: DEFAULT_AI;
};

/** The AI of `team`: explicit settings, or its coach's; `null`, the user's team. */
export const settingsOf = (
	state: SeriesState,
	config: SeriesConfig,
	team: string,
): AiSettings | null => {
	const settings = config.ai?.[config.teams.indexOf(team)] ?? null;
	return settings === "coach" ? coachSettings(state, team) : settings;
};

/** The coach of the user's team, for its turn; `null` when `team` is not the only user's. */
export const userCoachSettings = (
	state: SeriesState,
	config: SeriesConfig,
	team: string,
): AiSettings | null =>
	humanTeam(config) === team ? coachSettings(state, team) : null;

/** The team's own objective plan: its coach's priority, or its personality's (#364). */
export const planFor = (
	state: SeriesState,
	team: string,
	settings: AiSettings,
) =>
	planOf(
		settings.personality,
		state.match?.teams.find((t) => t.id === team)?.strategy.objectives,
	);

export type ChampionTurn = Turn & { readonly action: DraftAction };

interface TurnDecision {
	readonly decision: Decision;
	/** The options the coach chose among, best first. */
	readonly ranked: readonly Weighed[];
	/** The rival's likely answer to an option, when the AI looks ahead. */
	readonly replies: ReadonlyMap<string, Reply>;
}

/** A separate content identity keeps the scorer caches private to this reading. */
function asRead(content: AiContent, tiers: ByRole<Tier>): AiContent {
	return {
		...content,
		champions: content.champions.map((champion) => ({
			...champion,
			positions: champion.positions.map((position) => ({
				...position,
				tier: tiers[position.role].get(champion.id) ?? position.tier,
			})),
		})),
	};
}

/** What the AI reads of the series in the turn of `next`. */
function contextOf(
	state: SeriesState,
	config: SeriesConfig,
	next: ChampionTurn,
	settings: AiSettings,
	tiers?: ByRole<Tier>,
): AiContext {
	const draft = state.draft as GameDraft;
	const content = state.content as AiContent;
	const mine = config.teams.indexOf(next.team);
	const { picks, bans } = availabilityInput(config, state);
	const { readsRival, readsWins } = DIFFICULTY[difficultyOf(settings)];
	return {
		content: tiers ? asRead(content, tiers) : content,
		team: next.team,
		rival: other(config, next.team),
		order: (draft.first === next.side ? "first" : "last") as Order,
		side: next.side,
		plan: planFor(state, next.team, settings),
		step: draft.step,
		picks,
		bans,
		fearless: config.fearless,
		game: state.game,
		wins: [state.wins[mine] as number, state.wins[1 - mine] as number],
		winsNeeded: WINS_NEEDED[config.format],
		knowsRivalPools: readsRival,
		readsMastery: readsWins && next.action === "pick",
	};
}

/** Which champions a team can still take, whatever picks are supposed. */
function freeIn(state: SeriesState, config: SeriesConfig) {
	const input = availabilityInput(config, state);
	return (team: string, picks: AiContext["picks"]) => {
		const open = openTo(input, team);
		const taken = Object.values(picks).flat();
		if (taken.length === 0) return [...open];
		const left: string[] = [];
		for (const id of open) if (!taken.includes(id)) left.push(id);
		return left;
	};
}

type Score = (champion: string) => Readonly<Record<string, number>> | undefined;

/** The sum of `values`, each one times its weight. */
function weightedSum(values: readonly number[], weights: readonly Fixed[]) {
	let sum = 0;
	for (let k = 0; k < values.length; k++) {
		const points = values[k] as number;
		if (points === 0) continue;
		const weight = weights[k] as Fixed;
		// ×1 leaves the points as they are; `mul` would give the same.
		sum += weight === SCALE ? points : mul(points as Fixed, weight);
	}
	return sum;
}

/** The plain and the weighted total of each champion, without its breakdown. */
function totalsOf(ids: readonly string[], score: Score, weights: Weights) {
	const totals: number[] = new Array(ids.length).fill(0);
	const weighted: number[] = new Array(ids.length).fill(0);
	// Every record of a scorer has the same keys in the same order: their
	// weights are read once and the points by position.
	let keyWeights: readonly Fixed[] | undefined;
	for (let i = 0; i < ids.length; i++) {
		const scores = score(ids[i] as string);
		if (!scores) continue;
		keyWeights ??= Object.keys(scores).map(
			(key) => weights[key] ?? (SCALE as Fixed),
		);
		const values = Object.values(scores);
		let sum = 0;
		for (const points of values) sum += points;
		totals[i] = sum;
		weighted[i] = weightedSum(values, keyWeights);
	}
	return { totals, weighted };
}

/**
 * What the AI with `settings` decides in the ban or pick of `next`, drawing
 * from its stream of `scope`; `null` when no champion is free.
 */
export function decideTurn(
	state: SeriesState,
	config: SeriesConfig,
	next: ChampionTurn,
	settings: AiSettings,
	scope: "ai" | "assist",
	tiers?: ByRole<Tier>,
): TurnDecision | null {
	const ctx = contextOf(state, config, next, settings, tiers);
	const free = freeIn(state, config);
	const ids = free(next.team, ctx.picks);
	if (ids.length === 0) return null;

	const difficulty = difficultyOf(settings);
	const rules = DIFFICULTY[difficulty];
	const profile = PROFILES[settings.personality];
	const weights = weightsFor(settings.personality, difficulty, next.action);
	const score: Score = next.action === "ban" ? banScores(ctx) : pickScorer(ctx);
	// Every free champion is scored once for its totals; only the few that are
	// read later get their breakdown.
	const { totals, weighted } = totalsOf(ids, score, weights);
	const scoredAt = (index: number): Scored => {
		const champion = ids[index] as string;
		return { champion, components: nonzeroComponents(score(champion) ?? {}) };
	};
	const ahead = lookahead(
		ctx,
		topIndices(totals, ids, LOOKAHEAD_SHORTLIST).map(scoredAt),
		rules.lookahead,
		free,
	);
	// The look-ahead only adds a component to the shortlist.
	const adjusted = new Map<string, Scored>();
	for (const candidate of ahead.candidates) {
		adjusted.set(candidate.champion, candidate);
		weighted[ids.indexOf(candidate.champion)] = weightedTotal(
			candidate,
			weights,
		);
	}
	// Only the options the coach chooses among read the crossing: the detector
	// is too dear for every free champion.
	const count = rankedCount(profile, difficulty);
	const options = topIndices(weighted, ids, count).map(
		(index) => adjusted.get(ids[index] as string) ?? scoredAt(index),
	);
	const ranked = topRanked(
		rules.readsCrossings ? withCrossings(ctx, options) : options,
		weights,
		count,
	);
	const rng = createRng(
		deriveSeed(config.seed, SCOPES[scope], state.game, ctx.step),
	);
	const decision = chooseRanked(rng, ranked, profile, difficulty);
	return { decision, ranked, replies: ahead.replies };
}
