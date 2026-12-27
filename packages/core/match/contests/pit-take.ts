import type { Side } from "@rift-legends/contracts";
import { withMarks } from "../attribution/champion-weights";
import type { ConversionWindow } from "../conversion-window";
import { objectiveGold } from "../objective-gold";
import { gameSecond } from "../player-state";
import type { MatchState } from "../state";
import { chosenMarks } from "./baron-marks";
import type { ContestEvent } from "./contest";
import { type Edge, outcome } from "./edge";
import type { Objective } from "./objectives";
import { used } from "./resources";
import { stealAfterFight, type trySteal } from "./steal";

/**
 * The objective `controlling` won the pit for with `result` and takes at
 * `second` of the minute, or the rival jungler if he has `stolen` it.
 */
export function pitTake(
	state: MatchState,
	kind: Objective,
	second: number,
	result: Edge,
	controlling: Side,
	stolen: ReturnType<typeof trySteal>,
) {
	const award = stolen
		? {
				...stolen,
				...(result.down ? { down: result.down } : {}),
				...used(result),
			}
		: { side: controlling, ...outcome(result, controlling) };
	return {
		kind,
		zone: kind === "dragon" || kind === "elder" ? "dragon-pit" : "baron-pit",
		second,
		kills: [],
		...objectiveGold(
			state,
			kind,
			{ blue: 0, red: 0, [award.side]: 1 },
			gameSecond(state.minute, second),
		),
		...award,
	} satisfies ContestEvent;
}

/** As `pitTake`, the objective the winner of a fight takes in his `window` at second `at` of the game. */
export function fightPit(
	state: MatchState,
	kind: Objective,
	at: number,
	result: Edge,
	window: ConversionWindow,
) {
	const { side } = window;
	const second = at - gameSecond(state.minute, 0);
	const stolen =
		kind === "baron" ? stealAfterFight(state, side, at) : undefined;
	const taken = pitTake(state, kind, second, result, side, stolen);
	return withMarks(taken, kind === "baron" ? chosenMarks(window, taken) : []);
}
