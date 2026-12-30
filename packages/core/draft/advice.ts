import type { DraftAdvice } from "@rift-legends/contracts";
import type { ByRole } from "../meta/power";
import type { Tier } from "../meta/tiers";
import { QueryRejection } from "../server/dispatcher";
import { decideTurn, userCoachSettings } from "./ai-decision";
import { turn } from "./game";
import type { SeriesState } from "./series";

/** How many options the advice gives (plan 29, P2). */
const OPTIONS = 3;

interface Advisor {
	readonly assistant: NonNullable<DraftAdvice["assistant"]>;
	readonly rating: number;
	readonly tiers: ByRole<Tier>;
}

/**
 * The `draft.advice` query (plan 59): what the coach of the user's team would
 * do in this ban or pick, and the best options besides. It applies nothing and
 * draws from its own stream, so asking changes neither a fact nor a later draw.
 */
export function viewAdvice(
	state: SeriesState,
	advisor?: Advisor | null,
): DraftAdvice | QueryRejection {
	const { config, draft } = state;
	const next = state.phase === "draft" && draft ? turn(draft) : null;
	const settings =
		config && next && userCoachSettings(state, config, next.team);
	if (!draft || !state.content || !settings || next.action === "roles")
		return new QueryRejection({
			code: "wrong-action",
			params: { expected: "human" },
		});
	const { team, action } = next;
	const advice = { game: state.game, step: draft.step, team, action };
	if (advisor === null) return { ...advice, assistant: null, options: [] };
	const header = advisor ? { ...advice, assistant: advisor.assistant } : advice;
	const decided = decideTurn(
		state,
		config,
		{ ...next, action },
		advisor
			? { personality: settings.personality, coachRating: advisor.rating }
			: settings,
		"assist",
		advisor?.tiers,
	);
	if (!decided) return { ...header, options: [] };
	const { decision, ranked, replies } = decided;
	const others = ranked.filter(
		({ champion }) => champion !== decision.champion,
	);
	return {
		...header,
		options: [decision, ...others]
			.slice(0, OPTIONS)
			.map(({ champion, total, components }) => {
				const reply = replies.get(champion);
				return {
					champion,
					total,
					components: [...components],
					...(reply ? { reply } : {}),
				};
			}),
	};
}
