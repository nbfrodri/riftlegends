import {
	isLanePlates,
	LAST_LANE_PLATES,
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { clamp, idiv, max, min } from "../math/int";
import { assistPrice, killerExtra, killGold } from "./bounty";
import { activeFarm, deadNow, lostInMinute } from "./dead-passive";
import { withoutPlates } from "./map-state";
import type { MatchState } from "./state";

/**
 * Splits `total` by `weights` into integers that add up to `total`: each part
 * rounds down and the rest goes one by one to the largest remainders, ties to
 * the earlier index (so `ROLES` order for roles).
 */
export function split(total: number, weights: readonly number[]): number[] {
	const sum = weights.reduce((a, b) => a + b, 0);
	if (sum === 0 || total === 0) return weights.map(() => 0);
	const parts = weights.map((w) => idiv(total * w, sum));
	const order = weights
		.map((w, index) => ({ index, rest: (total * w) % sum }))
		.sort((a, b) => b.rest - a.rest || a.index - b.index);
	let left = total - parts.reduce((a, b) => a + b, 0);
	for (const { index } of order) {
		if (left === 0) break;
		parts[index] = (parts[index] as number) + 1;
		left -= 1;
	}
	return parts;
}

const weightsOf = (shares: Partial<Record<Role, number>>) =>
	ROLES.map((role) => shares[role] ?? 0);

const EQUAL = weightsOf({ top: 1, jungle: 1, mid: 1, bot: 1, support: 1 });

/**
 * Share of the passive income each role farms, per 10,000 (plan 08, #347):
 * the pro share of gold minus what kills, structures and objectives add. The
 * support farms little; the ADC the most. Calibrated by K7.
 */
export const FARM_SHARE: Record<Role, number> = {
	top: 1912,
	jungle: 2150,
	mid: 2043,
	bot: 2590,
	support: 1305,
};

/** Who farms a lane: the bottom lane is the ADC's, with a taste for the support. */
const LANE_SHARE: Record<string, readonly number[]> = {
	"lane-top": weightsOf({ top: 1 }),
	"lane-mid": weightsOf({ mid: 1 }),
	"lane-bot": weightsOf({ bot: 80, support: 20 }),
};

/**
 * The gold of an event that no kill paid, by role: lane gold goes to its
 * laners, as do the plates they take before 15:00 and those that go with their
 * tower then (local gold, #2028), and what the first tower of the game pays
 * more, to the five alike. The gold of the plates of a fall is what it pays
 * over the tower's own: the event tells it, whatever they were worth (#2270).
 */
export function restOfEvent(
	event: Pick<
		MatchEvent,
		"minute" | "kind" | "zone" | "tier" | "plates" | "firstTower"
	>,
	total: number,
	economy: Pick<MatchContent["rules"]["economy"], "tower">,
): number[] {
	const bounty = min(event.firstTower ?? 0, total);
	const each = split(bounty, EQUAL);
	return restByZone(event, total - bounty, economy).map(
		(gold, i) => gold + (each[i] as number),
	);
}

function restByZone(
	event: Pick<MatchEvent, "minute" | "kind" | "zone" | "tier" | "plates">,
	amount: number,
	{ tower }: Pick<MatchContent["rules"]["economy"], "tower">,
): number[] {
	const lane = LANE_SHARE[event.zone];
	if ((event.kind === "lane" || isLanePlates(event)) && lane)
		return split(amount, lane);
	// A tower pays half to the roles of its lane and half to the five.
	if (event.kind === "tower" && event.tier !== 4 && lane) {
		const { blue, red } = event.plates ?? { blue: 0, red: 0 };
		const early = event.minute <= LAST_LANE_PLATES && blue + red > 0;
		const own = withoutPlates(tower[(event.tier ?? 1) - 1] ?? 0);
		const local = early ? clamp(amount - own, 0, amount) : 0;
		const rest = amount - local;
		const half = rest - idiv(rest, 2);
		const byLane = split(local + half, lane);
		const shared = split(rest - half, EQUAL);
		return byLane.map((n, i) => n + (shared[i] as number));
	}
	return split(amount, EQUAL);
}

/** Where a player plays: its side and its index in `ROLES`. */
export interface Slot {
	readonly side: Side;
	readonly index: number;
}

/**
 * Gold each player earned in one event, by side and role (the passive income
 * is not here): kills and assists pay who made them, each side from what it
 * earned in the event and never more; the rest goes by `restOfEvent`.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function paidByRole(
	event: MatchEvent,
	slots: ReadonlyMap<string, Slot>,
	economy: MatchContent["rules"]["economy"],
): Record<Side, number[]> {
	const paid = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	const left = { blue: event.gold.blue, red: event.gold.red };
	const pay = (side: Side, slot: Slot, amount: number) => {
		const given = amount < left[side] ? amount : left[side];
		paid[slot.side][slot.index] =
			(paid[slot.side][slot.index] as number) + given;
		left[side] -= given;
	};
	for (const k of event.kills) {
		const killer = slots.get(k.killer);
		// In a fight both sides can score: a kill is its killer's side's.
		const side = killer?.side ?? event.side;
		if (killer) pay(side, killer, economy.kill + killerExtra(k));
		// One bag per kill, split among the assistants; the first takes the rest.
		const bag =
			economy.assist + assistPrice(k) + (k.firstBlood?.assistGold ?? 0);
		const share = idiv(bag, k.assists.length || 1);
		for (const [index, id] of k.assists.entries()) {
			const helper = slots.get(id);
			if (helper)
				pay(
					side,
					helper,
					index === 0 ? bag - share * (k.assists.length - 1) : share,
				);
		}
	}
	for (const side of ["blue", "red"] as const) {
		// An objective pays its killer his own part; the rest is the team's (#893).
		const finisher = event.finishers?.[side];
		if (finisher)
			pay(side, { side, index: ROLES.indexOf(finisher.role) }, finisher.gold);
		restOfEvent(event, left[side], economy).forEach((gold, i) => {
			paid[side][i] = (paid[side][i] as number) + gold;
		});
	}
	return paid;
}

/**
 * Farm of a won lane contest, the lane gold up to this much: what lane
 * pressure pays above it is pressure, not farm (#907, #1174).
 */
const LANE_FARM = 150;

/**
 * Lane farm of one event, by side and role (#1174): the farm of a lane trade,
 * to its winner's laners. The gold of its kills (the kill, its victim's level,
 * first blood or shutdown, or the assist bag) is not farm: the rest is the lane
 * gold, which farms up to `LANE_FARM`. Any other event farms nothing. Without
 * `economy`, a game whose every lane trade paid the whole of it (before #1258):
 * its kills paid something else, which its rules no longer say (#2186).
 */
export function laneFarmByRole(
	event: MatchEvent,
	economy: MatchContent["rules"]["economy"] | false,
): Record<Side, number[]> {
	const farm = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	const lane = LANE_SHARE[event.zone];
	if (event.kind !== "lane" || !lane) return farm;
	const kills = economy
		? event.kills.reduce(
				(sum, k) =>
					sum +
					killGold([k], economy) +
					killerExtra(k) +
					assistPrice(k) +
					(k.firstBlood?.assistGold ?? 0),
				0,
			)
		: 0;
	const laneGold = max(0, event.gold[event.side] - kills);
	farm[event.side] = split(min(LANE_FARM, laneGold), lane);
	return farm;
}

/** Passive income of one minute, by role. */
export const farmed = (income: number): number[] =>
	split(income, weightsOf(FARM_SHARE));

export interface SideEconomy {
	readonly gold: number;
	/** Gold each player earned, by role: events and passive income. */
	readonly paid: readonly number[];
	readonly kills: number;
}

/**
 * Adds the passive income of `minute` to a side, by role. A player still down
 * from a death in an earlier minute loses what the seconds down in this one
 * farm but the ambient gold (plan 38, #2186); `deadNow` takes the part of a death in its own minute.
 */
export function earnPassive(
	state: MatchState,
	side: Side,
	minute: number,
): MatchState[Side] {
	const own = state[side];
	const farm = state.context.farm[side];
	const income = farm.reduce((a, b) => a + b, 0);
	const active = activeFarm(state.context.farm)[side];
	const down = ROLES.map((role, i) =>
		own.players[role].idle.reduce(
			(lost, { from, to }) =>
				lost + lostInMinute(active[i] as number, from, to, minute),
			0,
		),
	);
	return {
		...own,
		gold: own.gold + income - down.reduce((a, b) => a + b, 0),
		paid: own.paid.map(
			(gold, i) => gold + (farm[i] as number) - (down[i] as number),
		),
	};
}

/** Credits both sides with their gold and kills from one event. */
export function markEconomy(state: MatchState, e: MatchEvent, loserSide: Side) {
	const winner = state[e.side];
	const loser = state[loserSide];
	// Fights and dives (a diver dies too, E4) give kills to both sides.
	const loserPlayers = Object.values(state.context[loserSide].players);
	const loserKills = e.kills.filter((kill) =>
		loserPlayers.includes(kill.killer),
	).length;
	const { slots, rules, farm } = state.context;
	const paid = paidByRole(e, slots, rules.economy);
	const down = deadNow(e, slots, activeFarm(farm), {
		blue: state.blue.players,
		red: state.red.players,
	});
	const earned = (own: SideEconomy, side: Side) =>
		own.paid.map(
			(gold, i) => gold + (paid[side][i] as number) - (down[side][i] as number),
		);
	const lostGold = (side: Side) => down[side].reduce((a, b) => a + b, 0);
	const won = {
		...winner,
		gold: winner.gold + e.gold[e.side] - lostGold(e.side),
		paid: earned(winner, e.side),
		kills: winner.kills + e.kills.length - loserKills,
	};
	const lost = {
		...loser,
		gold: loser.gold + e.gold[loserSide] - lostGold(loserSide),
		paid: earned(loser, loserSide),
		kills: loser.kills + loserKills,
	};
	return { won, lost };
}
