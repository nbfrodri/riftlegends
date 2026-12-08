import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import type { MatchCause } from "./cause-keys";
import { levelIn } from "./experience";
import { itemsIn } from "./items";
import { playerPoints, type Weights } from "./presence";
import type { Contest } from "./profile";
import type { MatchState } from "./state";

/**
 * Power spikes (plan 08, #338): what each player's levels and items over his
 * rival of the same role are worth in a contest. A share of the player's
 * worth there per level and per item, by `rules.spikes`; only roles with
 * weight in the contest and up on both sides count, since a rival down is
 * already the `numbers` cause. Blue's points over red's.
 */
export function spikesIn(
	state: MatchState,
	contest: Contest,
	weights: Weights,
	up: Readonly<Record<Side, readonly Role[]>>,
): MatchCause[] {
	const { spikes } = state.context.rules;
	let levels = 0;
	let items = 0;
	for (const role of ROLES) {
		if (weights[role] === 0) continue;
		if (!up.blue.includes(role) || !up.red.includes(role)) continue;
		const worth = playerPoints(contest, weights[role]);
		const level = levelIn(state, "blue", role) - levelIn(state, "red", role);
		const item =
			itemsIn(state, "blue", role).length - itemsIn(state, "red", role).length;
		levels += share(worth * level, spikes.level);
		items += share(worth * item, spikes.item);
	}
	const causes: MatchCause[] = [];
	if (levels !== 0) causes.push({ key: "levels", points: levels });
	if (items !== 0) causes.push({ key: "items", points: items });
	return causes;
}

/** `points × part / 10,000`, toward zero so that mirrored sides mirror. */
const share = (points: number, part: number) => {
	const scaled = points * part;
	return (scaled - (scaled % 10_000)) / 10_000;
};
