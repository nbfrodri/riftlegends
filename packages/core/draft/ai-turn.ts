import { type AiSettings, ROLES, type Role } from "@rift-legends/contracts";
import { comfort } from "../ai/components/comfort";
import { meta } from "../ai/components/meta";
import { PROFILES } from "../ai/profiles";
import { decideSide } from "../ai/side-choice";
import { indexContent } from "../content/content-index";
import { type Fixed, mul, SCALE } from "../math/fixed";
import { createRng } from "../rng/streams";
import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import {
	type ChampionTurn,
	decideTurn,
	planFor,
	settingsOf,
	userCoachSettings,
} from "./ai-decision";
import { type GameDraft, turn } from "./game";
import {
	apply,
	done,
	fail,
	type SeriesConfig,
	type SeriesState,
	seriesCommands,
} from "./series";
import { sideOptions, sideSeed } from "./sides";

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

/** The side or order choice of `team`, with `ai.sideDecided` before it. */
function takeSide(
	state: SeriesState,
	config: SeriesConfig,
	team: string,
	settings: AiSettings,
): Outcome<SeriesState> {
	const rng = createRng(sideSeed(config, state));
	const plan = planFor(state, team, settings);
	const decision = decideSide(rng, sideOptions(state), settings, plan);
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

/** The ban or pick of `next`, with `ai.decided` and its breakdown before it. */
function takeChampion(
	state: SeriesState,
	config: SeriesConfig,
	next: ChampionTurn,
	settings: AiSettings,
): Outcome<SeriesState> {
	const { team, action } = next;
	const decided = decideTurn(state, config, next, settings, "ai");
	if (!decided) return apply(state, team, "ban", null, false);
	const { decision, replies } = decided;
	const reply = replies.get(decision.champion);
	const acted = apply(state, team, action, decision.champion, false);
	if (!acted.ok) return acted;
	return done(
		acted.state,
		{
			type: "ai.decided",
			game: state.game,
			step: (state.draft as GameDraft).step,
			team,
			action,
			champion: decision.champion,
			total: decision.total,
			components: decision.components,
			alternatives: decision.alternatives,
			...(reply ? { reply } : {}),
		},
		...acted.facts,
	);
}

/** What `draft.ai` takes: `coach` hands the user's turn to their coach (plan 59). */
interface AiTurnOptions {
	readonly coach?: true | undefined;
}

/** Whose turn it is, or why it is nobody's; `next` is `null` when a side is chosen. */
function openTurn(
	{ phase, draft, chooser }: SeriesState,
	config: SeriesConfig,
) {
	if (phase === "side")
		return chooser && config.teams.includes(chooser)
			? { ok: true as const, team: chooser, next: null }
			: reject("wrong-action", { expected: "start" });
	if (phase !== "draft") return reject("wrong-action", { expected: phase });
	if (!draft) return reject("wrong-action", { expected: "start" });
	const next = turn(draft);
	return next
		? { ok: true as const, team: next.team, next }
		: reject("wrong-action", { expected: "result" });
}

/**
 * `draft.ai` (plan 07): the AI of the team whose turn it is acts, or with
 * `coach` the coach of the user's team, with the same streams as if the team
 * had been the AI's from the start.
 */
export function aiTurn(
	state: SeriesState,
	{ coach }: AiTurnOptions,
): Outcome<SeriesState> {
	const { config } = state;
	if (state.phase === "over") return fail("series-over");
	if (!config || !state.content)
		return fail("wrong-action", { expected: "start" });
	const open = openTurn(state, config);
	if (!open.ok) return open;
	const { team, next } = open;
	const settings = coach
		? userCoachSettings(state, config, team)
		: settingsOf(state, config, team);
	if (!settings)
		return fail("wrong-action", { expected: coach ? "ai" : "human" });

	if (!next) return takeSide(state, config, team, settings);
	const { side, action } = next;
	if (action !== "roles")
		return takeChampion(state, config, { team, side, action }, settings);
	const picks = (state.draft as GameDraft).picks[side];
	const roles = bestRoles(state, team, picks, settings);
	return seriesCommands["draft.roles"](state, { team, roles });
}
