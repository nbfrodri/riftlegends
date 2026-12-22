import { DRAKES, type Drake, type MatchEvent } from "@rift-legends/contracts";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { MatchState } from "./state";

/**
 * The elements of a map: its first dragon's, its second's, and the one every
 * dragon after them and the soul are of. All three are different (plan 35).
 */
export type DrakeOrder = readonly [Drake, Drake, Drake];

/** The order of a game, from a stream of its own: no other draw moves (O9). */
export function drakeOrder(seed: number, game: number): DrakeOrder {
	const rng = createRng(deriveSeed(seed, SCOPES.matchDrakes, game));
	const left: Drake[] = [...DRAKES];
	const draw = () => left.splice(int(rng, 0, left.length - 1), 1)[0] as Drake;
	return [draw(), draw(), draw()];
}

/** A dragon taken from `state`, with its element; any other event as it is. */
export function stampDrake(state: MatchState, event: MatchEvent): MatchEvent {
	if (event.kind !== "dragon") return event;
	const [first, second, map] = state.context.drakeOrder;
	const taken = state.blue.drakes.length + state.red.drakes.length;
	return { ...event, drake: taken === 0 ? first : taken === 1 ? second : map };
}
