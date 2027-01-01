import type { MarketOutlook, Role } from "@rift-legends/contracts";
import {
	KEY_PAIRS,
	NEW_PAIR,
	pairValue,
	recoveryTarget,
	seriesToReach,
} from "../competition/chemistry";
import type { MarketPlayer, MarketState } from "./market-people";
import { squadsOf } from "./market-squads";

type Change = NonNullable<MarketOutlook["chemistry"]>;
const partnersOf = (role: Role) =>
	KEY_PAIRS.filter(([a, b]) => a === role || b === role).map(([a, b]) =>
		a === role ? b : a,
	);

/** Compare the current five with a replacement, including an empty slot. */
export function starterChange(
	state: MarketState,
	role: Role,
	incoming: MarketPlayer | undefined,
): Change | undefined {
	const starters = squadsOf(state).clubs.get(state.career.team)?.starters;
	const outgoing = starters?.get(role);
	if (outgoing?.id === incoming?.id) return;
	const pairs = state.season.content.pairs ?? new Map();
	const lost: Change["lost"] = [];
	const recovered: Change["recovered"] = [];
	for (const other of partnersOf(role)) {
		const partner = starters?.get(other);
		if (!partner) continue;
		const value = (player: MarketPlayer | undefined) =>
			player ? pairValue(pairs, player.id, partner.id) : NEW_PAIR;
		const before = value(outgoing);
		const after = value(incoming);
		const mate = { partner: partner.id, role: partner.role };
		const target = recoveryTarget(before);
		if (after > NEW_PAIR) recovered.push({ ...mate, value: after });
		if (outgoing && target > after)
			lost.push({
				...mate,
				value: before,
				target,
				series: incoming
					? seriesToReach(incoming, partner, after, target)
					: null,
			});
	}
	return {
		role,
		outgoing: outgoing?.id ?? null,
		incoming: incoming?.id ?? null,
		lost,
		recovered,
	};
}

export function marketChemistry(state: MarketState, player: MarketPlayer) {
	const { team } = state.career;
	const squads = squadsOf(state);
	if (player.team !== team)
		return squads.wouldStart(player, team)
			? starterChange(state, player.role, player)
			: undefined;
	if (squads.clubs.get(team)?.starters.get(player.role)?.id !== player.id)
		return;
	return starterChange(state, player.role, squads.successorOf(player));
}
