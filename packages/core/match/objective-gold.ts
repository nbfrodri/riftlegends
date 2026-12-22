import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { LANES } from "./map-state";
import { isAlive, isStanding } from "./player-state";
import type { MatchState } from "./state";

// What the pits and the first tower pay since patch 26.1 (plan 35, #893).

/** The pits by the name of their gold in the rules. */
export type GoldPit = "grub" | "dragon" | "herald" | "baron" | "elder";

/**
 * Who kills an objective, first the jungler: the smite is his. Without him,
 * the carries, then the rest.
 */
const KILLERS: readonly Role[] = ["jungle", "bot", "mid", "top", "support"];

/**
 * Who of `side` kills an objective at second `at`: the first who is free; with
 * nobody free, the first still standing in the exchange he is in. A dead
 * player never does, so with the five down there is nobody.
 */
const killerOf = (state: MatchState, side: Side, at: number) =>
	KILLERS.find((role) => isAlive(state, side, role, at)) ??
	KILLERS.find((role) => isStanding(state[side].players[role], at));

/**
 * The gold of `taken` objectives of a pit by side at second `at`, and who
 * killed them: the killer's part is his alone, and is not paid without him,
 * and the global one goes to each of the five, up or down.
 */
export function objectiveGold(
	state: MatchState,
	kind: GoldPit,
	taken: Readonly<Record<Side, number>>,
	at: number,
): Pick<MatchEvent, "gold"> & {
	finishers: NonNullable<MatchEvent["finishers"]>;
} {
	const { killer, each } = state.context.rules.economy[kind];
	const gold = { blue: 0, red: 0 };
	const finishers: NonNullable<MatchEvent["finishers"]> = {};
	for (const side of ["blue", "red"] as const) {
		if (taken[side] === 0) continue;
		gold[side] = ROLES.length * each * taken[side];
		const role = killerOf(state, side, at);
		if (!role) continue;
		finishers[side] = { role, gold: killer * taken[side] };
		gold[side] += killer * taken[side];
	}
	return { gold, finishers };
}

/** `events` with the bounty of the first tower of the game, if it is there. */
export function withFirstTower(
	state: MatchState,
	events: readonly MatchEvent[],
): readonly MatchEvent[] {
	const first = events.findIndex((e) => e.kind === "tower");
	const fell = (lane: (typeof LANES)[number]) =>
		state.blue.towers[lane] + state.red.towers[lane] > 0;
	if (first < 0 || LANES.some(fell)) return events;
	const bounty = state.context.rules.economy.firstTower;
	return events.map((event, index) =>
		index === first
			? {
					...event,
					firstTower: bounty,
					gold: {
						...event.gold,
						[event.side]: event.gold[event.side] + bounty,
					},
				}
			: event,
	);
}
