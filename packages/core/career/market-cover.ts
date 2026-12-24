import type { Role } from "@rift-legends/contracts";
import { max, min } from "../math/int";
import { reject } from "../server/reject";
import type { Career } from "./career";
import type { Rejected } from "./market-answers";
import { awaitsAnswer } from "./market-budget";
import { tradersOn } from "./market-calendar";
import { isUsers, type MarketPlayer, type MarketState } from "./market-people";
import { squadsOf } from "./market-squads";

// Whether a club can go on playing without someone (plan 17, N2, K4 and W5;
// #1742). Nobody can play a day without a position, so a club does not lose the
// only one who plays it, by sale or by clause, unless it has time to replace
// him. It is the same for whoever buys and whoever sells.

/** Whether a club has paid his clause and waits for his answer (N2). */
export const isClausePaid = ({ market }: Career, player: string) =>
	market.negotiations.some(
		(offer) =>
			"player" in offer &&
			offer.player === player &&
			offer.kind === "buyout" &&
			awaitsAnswer(offer),
	);

/**
 * Whether his club has someone else in his position. Whoever leaves by a
 * clause already paid does not count: nobody can stop it.
 */
export const isCovered = (state: MarketState, player: MarketPlayer) =>
	squadsOf(state)
		.matesOf(player)
		.some(({ id }) => !isClausePaid(state.career, id));

/** What a club could still do about a position after today. */
export interface Tomorrow {
	/** Whether a club can sign tomorrow. */
	readonly trades: (team: string) => boolean;
	/** The players left to sign for a position once every vacancy has one. */
	readonly left: number;
}

/** The free agents of a position, but for those about to replace a starter. */
function freeAgents(state: MarketState, role: Role) {
	const { clubs, byRole } = squadsOf(state);
	const leaving = new Set<string>(
		state.career.market.negotiations.flatMap((offer) =>
			"player" in offer &&
			offer.status === "interested" &&
			clubs.get(offer.from)?.starters.has(role)
				? [offer.player]
				: [],
		),
	);
	return (byRole.get(role) ?? []).filter(
		({ id, team }) => team === null && !leaving.has(id),
	).length;
}

/** How many of the players of a position a club could do without. */
const spareOf = (
	{ career, season }: MarketState,
	players: readonly MarketPlayer[],
) =>
	min(
		max(0, players.length - 1),
		// Nobody moves twice in a season.
		players.filter(({ id }) => career.market.joined[id] !== season.year).length,
	);

/**
 * The players left for a position once each club without anyone has taken one:
 * free agents and whoever an AI club can spare tomorrow.
 */
export function playersLeft(
	state: MarketState,
	role: Role,
	trades: Tomorrow["trades"],
) {
	const { clubs, byRole } = squadsOf(state);
	const players = byRole.get(role) ?? [];
	let left = freeAgents(state, role);
	for (const [team, { starters }] of clubs) {
		if (!starters.has(role)) left--;
		else if (!isUsers(state.career, team) && trades(team))
			left += spareOf(
				state,
				players.filter((player) => player.team === team),
			);
	}
	return left;
}

/**
 * Why `buyer` cannot take `player` from his club today, if so: nobody else
 * plays his position there and it has no time, or nobody, to replace him.
 */
export function lossRefusal(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	tomorrow?: Tomorrow,
): Rejected | null {
	const { team, role } = player;
	if (team === null || team === buyer || isCovered(state, player)) return null;
	const { season, day } = state;
	const trades = tomorrow?.trades ?? tradersOn(season, "transfer", day + 1);
	const left = tomorrow?.left ?? playersLeft(state, role, trades);
	// Whoever buys him to fill a vacancy no longer needs one of those left.
	const taken = squadsOf(state).clubs.get(buyer)?.starters.has(role) ? 1 : 0;
	return trades(team) && left >= taken
		? null
		: reject("roster-minimum", { role });
}
