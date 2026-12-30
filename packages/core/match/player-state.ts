import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
	type Spell,
} from "@rift-legends/contracts";
import { respawnTime } from "./death-timer";
import type { Slot } from "./economy";
import { levelIn } from "./experience";
import type { MatchState } from "./state";

/**
 * What a player carries through the game. `respawnAt` is the plan 08 #523
 * state; the ultimate (#339) and the summoner spells (#374) join it here.
 */
export interface PlayerState {
	/** Second of the game the player comes back; alive when it is not ahead. */
	readonly respawnAt: number;
	/** Second of the game of the last death. */
	readonly diedAt: number;
	/**
	 * When he farms nothing, for the passive gold he loses: his last death, and
	 * the ones before it whose end is still to pay (#2247).
	 */
	readonly idle: readonly Idle[];
	/**
	 * Second of the game of the last kill the player took part in. Another
	 * contest of the minute that starts earlier leaves him out: he is still in
	 * the exchange that resolved before it.
	 */
	readonly busyUntil: number;
	/** Second of the game the ultimate is back; it runs while the player is dead (#339). */
	readonly ultReadyAt: number;
	/** Haste his last ultimate was cast with, and what a hextech dragon added since (#911). */
	readonly ultHaste: number;
	/** The two summoner spells, in the order of the assignment, and when each is back (#374). */
	readonly spells: readonly [SpellState, SpellState];
}

/** Seconds of the game `[from, to)` a player farms nothing in. */
interface Idle {
	readonly from: number;
	readonly to: number;
}

interface SpellState {
	readonly id: Spell;
	readonly readyAt: number;
}

export type SidePlayers = Readonly<Record<Role, PlayerState>>;

/** Everyone up with every resource ready, carrying the spells of `pairs`. */
export const startPlayers = (
	pairs: Readonly<Record<Role, readonly [Spell, Spell]>>,
): SidePlayers =>
	Object.fromEntries(
		ROLES.map((role) => [
			role,
			{
				respawnAt: 0,
				diedAt: 0,
				idle: [],
				busyUntil: 0,
				ultReadyAt: 0,
				ultHaste: 0,
				spells: [
					{ id: pairs[role][0], readyAt: 0 },
					{ id: pairs[role][1], readyAt: 0 },
				],
			},
		]),
	) as unknown as Record<Role, PlayerState>;

/** Second of the game of `second` in `minute` (minutes count from 1). */
export const gameSecond = (minute: number, second: number) =>
	(minute - 1) * 60 + second;

/** The minute (counted from 1) of a second of the game. */
export const minuteOfSecond = (second: number) =>
	(second - (second % 60)) / 60 + 1;

/**
 * Whether the player can take part in something at `second` of the game: he is
 * back from his last death and out of the last exchange he was in.
 */
export const isAlive = (
	state: MatchState,
	side: Side,
	role: Role,
	second: number,
) => {
	const player = state[side].players[role];
	return player.respawnAt <= second && player.busyUntil <= second;
};

/** Whether the player is not dead at `second`, even if still in an exchange. */
export const isStanding = (player: PlayerState, second: number) =>
	player.respawnAt <= second || player.diedAt > second;

/** The roles of `side` that are alive at `second`, in `ROLES` order. */
export const aliveRoles = (state: MatchState, side: Side, second: number) =>
	ROLES.filter((role) => isAlive(state, side, role, second));

/**
 * Seconds of camps a death costs a jungler besides the time down: walking back
 * to them (plan 42 §10, #2247). A pro loses 3.6 CS with each; the time down
 * alone takes 2.7.
 */
const WALK_BACK = 7;

/** Second from which the player of `index`, by role, farms again after a death. */
export const farmsAt = (index: number, respawnAt: number) =>
	ROLES[index] === "jungle" ? respawnAt + WALK_BACK : respawnAt;

/** Second of the game a kill happens: its event plus its place in the fight. */
export const killSecond = (
	event: MatchEvent,
	kill: MatchEvent["kills"][number],
) => gameSecond(event.minute, event.second) + (kill.fightSecond ?? 0);

/** Sets when each victim of an event comes back, by the formula of #528. */
export function timeDeaths(state: MatchState, event: MatchEvent): MatchEvent {
	if (event.kills.length === 0) return event;
	const { slots, rules } = state.context;
	return {
		...event,
		kills: event.kills.map((kill) => {
			const slot = slots.get(kill.victim);
			if (!slot) return kill;
			const second = killSecond(event, kill);
			// The victim's own level as the event comes (#338).
			const level = levelIn(state, slot.side, ROLES[slot.index] as Role);
			return {
				...kill,
				respawnAt: respawnTime(rules.deathTimer, level, second),
			};
		}),
	};
}

/**
 * `idle` with a death at `died` more, told in `minute`. Before he was back at
 * his farm, the same stretch goes on. After it another one starts, and the
 * earlier ones stay only if they go past `minute`: until then they are paid.
 */
const idleAfter = (
	idle: readonly Idle[],
	died: number,
	to: number,
	minute: number,
): readonly Idle[] => {
	const last = idle.at(-1);
	return last && died < last.to
		? [...idle.slice(0, -1), { from: last.from, to }]
		: [
				...idle.filter((stretch) => stretch.to > gameSecond(minute + 1, 0)),
				{ from: died, to },
			];
};

/** Marks the victims of an event as down, and everyone in it as busy until then. */
export function markDeaths(
	state: MatchState,
	event: MatchEvent,
): Record<Side, SidePlayers> {
	if (event.kills.length === 0) {
		return { blue: state.blue.players, red: state.red.players };
	}
	const players = {
		blue: { ...state.blue.players },
		red: { ...state.red.players },
	};
	const take = (
		id: string,
		change: (own: PlayerState, index: number) => Partial<PlayerState>,
	) => {
		const slot: Slot | undefined = state.context.slots.get(id);
		if (!slot) return;
		const role = ROLES[slot.index] as Role;
		const own = players[slot.side][role];
		players[slot.side][role] = { ...own, ...change(own, slot.index) };
	};
	for (const kill of event.kills) {
		const second = killSecond(event, kill);
		const busy = (own: PlayerState) => ({
			busyUntil: own.busyUntil > second ? own.busyUntil : second,
		});
		take(kill.killer, busy);
		for (const id of kill.assists) take(id, busy);
		take(kill.victim, (own, index) => ({
			...busy(own),
			...(kill.respawnAt === undefined
				? {}
				: {
						respawnAt: kill.respawnAt,
						diedAt: second,
						idle: idleAfter(
							own.idle,
							second,
							farmsAt(index, kill.respawnAt),
							event.minute,
						),
					}),
		}));
	}
	return players;
}

/**
 * Puts on cooldown, on both sides, the ultimates and spells a contest counted
 * (#339, #374). `haste` is the one each player has as he casts.
 */
export function markSpent(
	players: Record<Side, SidePlayers>,
	event: MatchEvent,
	haste: (side: Side, role: Role) => number,
): Record<Side, SidePlayers> {
	const { spent } = event;
	if (!spent) return players;
	const next = { blue: { ...players.blue }, red: { ...players.red } };
	for (const side of ["blue", "red"] as const) {
		for (const { role, resource, readyAt } of spent[side]) {
			const own = next[side][role];
			const back = (spell: SpellState) =>
				spell.id === resource ? { id: spell.id, readyAt } : spell;
			next[side][role] =
				resource === "ult"
					? { ...own, ultReadyAt: readyAt, ultHaste: haste(side, role) }
					: {
							...own,
							spells: own.spells.map(back) as [SpellState, SpellState],
						};
		}
	}
	return next;
}
