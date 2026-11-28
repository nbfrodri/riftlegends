import { type AiSettings, ROLES, type Role } from "@rift-legends/contracts";
import {
	chooseRanked,
	DIFFICULTY,
	difficultyOf,
	rankedCount,
	type Scored,
	topIndices,
	weigh,
	weightedTotal,
} from "../ai/choose";
import { banScores } from "../ai/components/ban";
import { comfort } from "../ai/components/comfort";
import { meta } from "../ai/components/meta";
import { pickScorer } from "../ai/components/pick";
import { indexContent } from "../ai/content-index";
import { type AiContext, nonzeroComponents } from "../ai/context";
import { lookahead } from "../ai/lookahead";
import { PROFILES } from "../ai/profiles";
import { decideSide } from "../ai/side-choice";
import { type Fixed, mul, SCALE } from "../math/fixed";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { CommandHandler } from "../server/dispatcher";
import { type AvailabilityInput, availability } from "./availability";
import { type GameDraft, turn } from "./game";
import type { Order } from "./order";
import {
	apply,
	availabilityInput,
	done,
	fail,
	type SeriesConfig,
	type SeriesState,
	seriesCommands,
	WINS_NEEDED,
} from "./series";
import { sideOptions, sideSeed } from "./sides";

const LOOKAHEAD_SHORTLIST = 5;
/** What a team without a coach in the content plays with (plan 09, Q2). */
const DEFAULT_AI: AiSettings = {
	personality: "balanced",
	difficulty: "normal",
};

/** The AI of `team`: explicit settings, or the ones its coach gives. */
const settingsOf = (
	state: SeriesState,
	config: SeriesConfig,
	team: string,
): AiSettings | null => {
	const settings = config.ai?.[config.teams.indexOf(team)] ?? null;
	if (settings !== "coach") return settings;
	const coach = state.match?.teams.find((t) => t.id === team)?.coach;
	return coach
		? { personality: coach.personality, coachRating: coach.rating }
		: DEFAULT_AI;
};

/** The five picks in the roles that best fit tier and comfort; ties keep `ROLES` order. */
const bestRoles = (
	state: SeriesState,
	team: string,
	picks: readonly string[],
	settings: AiSettings,
) => {
	const index = indexContent(
		state.content as NonNullable<SeriesState["content"]>,
	);
	const roster = index.rosters.get(team);
	const { weights } = PROFILES[settings.personality];
	const fit = (champion: string, role: Role) => {
		const tier = index.champions
			.get(champion)
			?.positions.find((p) => p.role === role)?.tier;
		// Maximise the number of playable lanes first. Even five maximum
		// tier and comfort scores together are below this penalty.
		if (!tier) return -1_000 * SCALE;
		return (
			mul(meta(tier) as Fixed, weights.meta ?? (SCALE as Fixed)) +
			mul(
				comfort(roster?.get(role), champion) as Fixed,
				weights.comfort ?? (SCALE as Fixed),
			)
		);
	};
	// Each pick's fit in each role, read once for the 120 orders.
	const fits = new Map(
		picks.map((champion) => [
			champion,
			ROLES.map((role) => fit(champion, role)),
		]),
	);
	let best: { score: number; order: string[] } | null = null;
	const permute = (left: readonly string[], order: string[], score: number) => {
		if (left.length === 0) {
			if (!best || score > best.score) best = { score, order };
			return;
		}
		const role = order.length;
		for (const champion of left) {
			permute(
				left.filter((c) => c !== champion),
				[...order, champion],
				score + ((fits.get(champion) as number[])[role] as number),
			);
		}
	};
	permute(picks, [], 0);
	const order = (best as { order: string[] } | null)?.order ?? [...picks];
	return Object.fromEntries(ROLES.map((role, i) => [role, order[i]])) as Record<
		Role,
		string
	>;
};

const opened = new WeakMap<
	readonly string[],
	WeakMap<AvailabilityInput["previous"], Map<string, readonly string[]>>
>();

/**
 * What is open to a team whatever the picks are; the picks only take from it.
 * The same pool, games and bans give the same list, so each game reads it
 * once per team and set of bans.
 */
function openTo(input: AvailabilityInput, team: string): readonly string[] {
	let byGames = opened.get(input.pool);
	if (!byGames) {
		byGames = new WeakMap();
		opened.set(input.pool, byGames);
	}
	let byKey = byGames.get(input.previous);
	if (!byKey) {
		byKey = new Map();
		byGames.set(input.previous, byKey);
	}
	const key = JSON.stringify([team, input.fearless, input.bans]);
	let open = byKey.get(key);
	if (!open) {
		const lock = new Set(
			availability({ ...input, picks: {} }, team)
				.filter((entry) => entry.status !== "free")
				.map((entry) => entry.champion),
		);
		open = input.pool.filter((id) => !lock.has(id));
		byKey.set(key, open);
	}
	return open;
}

/**
 * `draft.ai` (plan 07): the AI of the team whose turn it is acts. Bans and
 * picks emit `ai.decided` with the breakdown right before the action.
 */
export const aiTurn: CommandHandler<SeriesState> = (state) => {
	const { config } = state;
	if (state.phase === "over") return fail("series-over");
	if (!config || !state.content)
		return fail("wrong-action", { expected: "start" });

	if (state.phase === "side") {
		const team = state.chooser as string;
		const settings = settingsOf(state, config, team);
		if (!settings) return fail("wrong-action", { expected: "human" });
		const rng = createRng(sideSeed(config, state));
		const decision = decideSide(rng, sideOptions(state), settings);
		const chosen = seriesCommands["side.choose"](state, {
			team,
			choice: decision.choice,
		});
		if (!chosen.ok) return chosen;
		return done(
			chosen.state,
			{ type: "ai.sideDecided", game: state.game, team, ...decision },
			...chosen.facts,
		);
	}
	if (state.phase !== "draft")
		return fail("wrong-action", { expected: state.phase });

	const draft = state.draft as GameDraft;
	const next = turn(draft);
	if (!next) return fail("wrong-action", { expected: "result" });
	const settings = settingsOf(state, config, next.team);
	if (!settings) return fail("wrong-action", { expected: "human" });
	if (next.action === "roles") {
		const roles = bestRoles(state, next.team, draft.picks[next.side], settings);
		return seriesCommands["draft.roles"](state, { team: next.team, roles });
	}

	const difficulty = difficultyOf(settings);
	const rules = DIFFICULTY[difficulty];
	const rival =
		next.team === config.teams[0] ? config.teams[1] : config.teams[0];
	const mine = config.teams.indexOf(next.team);
	const input = availabilityInput(config, state);
	const ctx: AiContext = {
		content: state.content,
		team: next.team,
		rival,
		order: (draft.first === next.side ? "first" : "last") as Order,
		step: draft.step,
		picks: input.picks,
		bans: input.bans,
		fearless: config.fearless,
		game: state.game,
		wins: [state.wins[mine] as number, state.wins[1 - mine] as number],
		winsNeeded: WINS_NEEDED[config.format],
		knowsRivalPools: rules.readsRival,
	};
	const free = (team: string, picks: AiContext["picks"]) => {
		const open = openTo(input, team);
		const taken = Object.values(picks).flat();
		if (taken.length === 0) return [...open];
		const left: string[] = [];
		for (const id of open) if (!taken.includes(id)) left.push(id);
		return left;
	};

	const profile = PROFILES[settings.personality];
	const { weights } = profile;
	const score: (
		champion: string,
	) => Readonly<Record<string, number>> | undefined =
		next.action === "ban" ? banScores(ctx) : pickScorer(ctx);
	const componentsOf = (champion: string) => {
		const scores = score(champion);
		return scores ? nonzeroComponents(scores) : [];
	};
	// Every free champion is scored once for its plain and weighted totals; only
	// the few that are read later get their breakdown.
	const ids = free(next.team, input.picks);
	if (ids.length === 0) {
		return apply(state, next.team, "ban", null, false);
	}
	const totals: number[] = new Array(ids.length);
	const weighted: number[] = new Array(ids.length);
	// Every record of a scorer has the same keys in the same order: their
	// weights are read once and the points by position.
	let keyWeights: readonly Fixed[] | undefined;
	for (let i = 0; i < ids.length; i++) {
		const scores = score(ids[i] as string);
		let sum = 0;
		let weightedSum = 0;
		if (scores) {
			keyWeights ??= Object.keys(scores).map(
				(key) => weights[key] ?? (SCALE as Fixed),
			);
			const values = Object.values(scores);
			for (let k = 0; k < values.length; k++) {
				const points = values[k] as number;
				if (points === 0) continue;
				const weight = keyWeights[k] as Fixed;
				sum += points;
				// ×1 leaves the points as they are; `mul` would give the same.
				weightedSum += weight === SCALE ? points : mul(points as Fixed, weight);
			}
		}
		totals[i] = sum;
		weighted[i] = weightedSum;
	}
	const shortlisted = topIndices(totals, ids, LOOKAHEAD_SHORTLIST);
	const ahead = lookahead(
		ctx,
		shortlisted.map((i) => ({
			champion: ids[i] as string,
			components: componentsOf(ids[i] as string),
		})),
		rules.lookahead as 0 | 1 | 2,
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
	const ranked = topIndices(
		weighted,
		ids,
		rankedCount(profile, difficulty),
	).map((i) => {
		const champion = ids[i] as string;
		return weigh(
			adjusted.get(champion) ?? {
				champion,
				components: componentsOf(champion),
			},
			weights,
		);
	});

	const rng = createRng(
		deriveSeed(config.seed, SCOPES.ai, state.game, draft.step),
	);
	const decision = chooseRanked(rng, ranked, profile, difficulty);
	const reply = ahead.replies.get(decision.champion);
	const acted = apply(state, next.team, next.action, decision.champion, false);
	if (!acted.ok) return acted;
	return done(
		acted.state,
		{
			type: "ai.decided",
			game: state.game,
			step: draft.step,
			team: next.team,
			action: next.action,
			champion: decision.champion,
			total: decision.total,
			components: decision.components,
			alternatives: decision.alternatives,
			...(reply ? { reply } : {}),
		},
		...acted.facts,
	);
};
