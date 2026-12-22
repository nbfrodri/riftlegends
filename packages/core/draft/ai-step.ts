import type { Outcome } from "../server/dispatcher";
import { aiTurn } from "./ai-turn";
import { type SeriesState, seriesCommands } from "./series";

/** The next step of a series without a user: an AI turn, or the drafted game. */
export const aiStep = (state: SeriesState): Outcome<SeriesState> =>
	state.phase === "result"
		? seriesCommands["match.play"](state, {})
		: aiTurn(state, {});
