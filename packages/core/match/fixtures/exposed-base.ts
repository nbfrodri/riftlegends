import { lazy } from "../../test/lazy";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { defended } from "./defended";
import { matchSetup } from "./setup";

/** The minute of the base turret tests (#1848). */
export const MINUTE = 30;
/** Half past it, when the pushes are asked. */
export const AT = gameSecond(MINUTE, 30);

const base = lazy(() => createMatch(matchSetup()));

/** Red with its three lanes open and `alive` players up, in the match of `seed`. */
export const exposed = (
	seed: number,
	{ alive = 5, minute = MINUTE } = {},
): MatchState => {
	const state = base();
	return defended(
		{
			...state,
			context: { ...state.context, seed },
			minute,
			red: { ...state.red, towers: { top: 2, mid: 2, bot: 2 } },
		},
		alive,
		gameSecond(minute + 1, 0),
	);
};

export const seeds = (count: number) =>
	Array.from({ length: count }, (_, i) => i + 1);
