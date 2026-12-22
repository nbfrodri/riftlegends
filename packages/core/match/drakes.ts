import {
	DRAKES,
	type Drake,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { MatchCause } from "./cause-keys";
import { hasteOf, itemsIn } from "./items";
import { soulOf } from "./objective-state";
import { gameSecond, type SidePlayers } from "./player-state";
import type { Contest } from "./profile";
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

type DrakeRules = MatchState["context"]["rules"]["drakes"];

/**
 * Points of a side's dragons and of its soul in a kind of contest (#911):
 * each dragon its type's, the soul its type's. Each type is worth the same in
 * all; only where it weighs changes.
 */
export function drakePoints(
	rules: DrakeRules,
	drakes: readonly Drake[],
	contest: Contest,
) {
	const soul = soulOf({ drakes });
	return {
		dragons: drakes.reduce(
			(sum, drake) => sum + rules.dragon[drake][contest],
			0,
		),
		soul: soul ? rules.soul[soul][contest] : 0,
	};
}

/** Ultimate haste of a side's hextech dragons: the rest of their worth (#911). */
export const drakeHaste = (rules: DrakeRules, drakes: readonly Drake[]) =>
	drakes.filter((drake) => drake === "hextech").length * rules.hextechHaste;

/** Haste of an ultimate cast now: the player's items (#338) and his side's hextech dragons. */
export const ultHaste = (state: MatchState, side: Side, role: Role) =>
	hasteOf(itemsIn(state, side, role), state.context.rules.items) +
	drakeHaste(state.context.rules.drakes, state[side].drakes);

/**
 * Dragon vengeance (#912): in a dragon's contest a side loses points for each
 * dragon it has, so the side going for its soul finds it harder. Not in the
 * elder's nor in any other contest.
 */
export const dragonVengeance = (
	rules: DrakeRules,
	drakes: readonly Drake[],
): MatchCause[] =>
	drakes.length > 0
		? [{ key: "dragonVengeance", points: 0 - rules.vengeance * drakes.length }]
		: [];

/**
 * The players of `state` once `event` is marked: a hextech dragon shortens
 * what is left of each cooldown of its side's ultimates by its haste, over the
 * one each was cast with: an item bought since does not count (O13b).
 */
export function hastened(
	state: MatchState,
	event: MatchEvent,
	players: Record<Side, SidePlayers>,
): Record<Side, SidePlayers> {
	if (event.kind !== "dragon" || event.drake !== "hextech") return players;
	const { hextechHaste } = state.context.rules.drakes;
	const side = event.side;
	const at = gameSecond(event.minute, event.second);
	const own = { ...players[side] };
	for (const role of ROLES) {
		const { ultReadyAt, ultHaste } = own[role];
		if (ultReadyAt <= at) continue;
		const old = 100 + ultHaste;
		const left = roundHalfEven((ultReadyAt - at) * old, old + hextechHaste);
		own[role] = {
			...own[role],
			ultReadyAt: at + left,
			ultHaste: ultHaste + hextechHaste,
		};
	}
	return { ...players, [side]: own };
}
