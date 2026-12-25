import type { Side } from "@rift-legends/contracts";
import { objectiveGold } from "../objective-gold";
import { gameSecond } from "../player-state";
import type { MatchState } from "../state";
import type { ContestEvent } from "./contest";
import { type Edge, outcome } from "./edge";
import type { Objective } from "./objectives";
import { used } from "./resources";
import type { trySteal } from "./steal";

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
