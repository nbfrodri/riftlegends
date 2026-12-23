import type { Outcome } from "../server/dispatcher";
import { aiTurn } from "./ai-turn";
import {
	type MaplessSeries,
	playForResult,
	type SeriesState,
	seriesCommands,
} from "./series";

/** The next step of a series without a user: an AI turn, or the drafted game. */
export const aiStep = (state: SeriesState): Outcome<SeriesState> =>
	state.phase === "result"
		? seriesCommands["match.play"](state, {})
		: aiTurn(state, {});

/** `aiStep` for whoever only reads the result: the games leave no map (#1751). */
export function resultStep(series: MaplessSeries): Outcome<MaplessSeries> {
	const state: SeriesState = { ...series, maps: [] };
	return state.phase === "result"
		? playForResult(state, {})
		: aiTurn(state, {});
}
