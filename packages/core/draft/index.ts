import {
	type AiContent,
	draftCommands,
	draftQueries,
	type MatchContent,
} from "@rift-legends/contracts";
import { createDispatcher } from "../server/dispatcher";
import { viewAdvice } from "./advice";
import { aiTurn } from "./ai-turn";
import { viewChampion } from "./champion-card";
import { viewDatabase } from "./database";
import { viewPlan } from "./match-plan";
import { viewPreview } from "./match-preview";
import { viewMatch } from "./match-view";
import { viewOptions } from "./options";
import { viewPreviousLeaders, viewPreviousStats } from "./previous-stats";
import {
	type ContentLibrary,
	initialSeries,
	type SeriesState,
	seriesCommands,
} from "./series";
import { viewSummary } from "./summary";
import { viewDraft } from "./view";

export type { ContentLibrary, SeriesState } from "./series";

/** Dispatcher of the draft catalog (plan 06). */
export const draftDispatcher = createDispatcher<SeriesState>()(
	{ commands: draftCommands, queries: draftQueries },
	{
		commands: { ...seriesCommands, "draft.ai": aiTurn },
		queries: {
			"draft.view": viewDraft,
			"draft.advice": (state) => viewAdvice(state),
			"draft.champion": viewChampion,
			"match.preview": viewPreview,
			"match.plan": viewPlan,
			"match.view": viewMatch,
			"series.summary": viewSummary,
			"series.options": viewOptions,
			"content.database": viewDatabase,
			"content.previousStats": viewPreviousStats,
			"content.previousLeaders": viewPreviousLeaders,
		},
	},
);

/**
 * A session whose AI teams read `content` (plan 07) and whose games are played
 * with `match` (plan 08). `library` adds the other sets a series can name; the
 * given content is the `fictional` one.
 */
export const draftStateWith = (
	content: AiContent,
	match: MatchContent | null = null,
	library: ContentLibrary = {},
): SeriesState => ({
	...initialSeries,
	content,
	match,
	library: match
		? { fictional: () => ({ content, match }), ...library }
		: library,
});
