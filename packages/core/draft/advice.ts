import type { DraftAdvice } from "@rift-legends/contracts";
import { QueryRejection } from "../server/dispatcher";
import { coachSettings, decideTurn, settingsOf } from "./ai-decision";
import { turn } from "./game";
import type { SeriesState } from "./series";

/** How many options the advice gives (plan 29, P2). */
const OPTIONS = 3;

/**
 * The `draft.advice` query (plan 59): what the coach of the user's team would
 * do in this ban or pick, and the best options besides. It applies nothing and
 * draws from its own stream, so asking changes neither a fact nor a later draw.
 */
export function viewAdvice(state: SeriesState): DraftAdvice | QueryRejection {
	const { config, draft } = state;
	const next = state.phase === "draft" && draft ? turn(draft) : null;
	if (
		!config ||
		!draft ||
		!state.content ||
		!next ||
		next.action === "roles" ||
		settingsOf(state, config, next.team)
	)
		return new QueryRejection({
			code: "wrong-action",
			params: { expected: "human" },
		});
	const { team, action } = next;
	const decided = decideTurn(
		state,
		config,
		{ ...next, action },
		coachSettings(state, team),
		"assist",
	);
	const advice = { game: state.game, step: draft.step, team, action };
	if (!decided) return { ...advice, options: [] };
	const { decision, ranked, replies } = decided;
	const others = ranked.filter(
		({ champion }) => champion !== decision.champion,
	);
	return {
		...advice,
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
