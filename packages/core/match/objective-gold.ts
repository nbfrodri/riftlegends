import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { LANES } from "./map-state";
import { isAlive } from "./player-state";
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
 * The gold of `taken` objectives of a pit by side at second `at`, and who
 * killed them: the killer's part is his alone and the global one goes to each
 * of the five, up or down.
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
	const total = killer + ROLES.length * each;
	const finishers: { blue?: Role; red?: Role } = {};
	for (const side of ["blue", "red"] as const) {
		if (taken[side] > 0)
			finishers[side] =
				KILLERS.find((role) => isAlive(state, side, role, at)) ?? "jungle";
	}
	return {
		gold: { blue: total * taken.blue, red: total * taken.red },
		finishers,
	};
}

/** The pit an event was played for, if any. */
export const goldPit = ({ kind }: Pick<MatchEvent, "kind">): GoldPit | null =>
	kind === "grub" ||
	kind === "dragon" ||
	kind === "herald" ||
	kind === "baron" ||
	kind === "elder"
		? kind
		: null;

/** `events` with the bounty of the first tower of the game, if it is there. */
export function withFirstTower(
	state: MatchState,
	events: readonly MatchEvent[],
): MatchEvent[] {
	const standing = LANES.every(
		(lane) => state.blue.towers[lane] + state.red.towers[lane] === 0,
	);
	const first = standing ? events.findIndex((e) => e.kind === "tower") : -1;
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
