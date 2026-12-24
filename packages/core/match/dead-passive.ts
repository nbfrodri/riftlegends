import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { max, min } from "../math";
import type { Slot } from "./economy";
import { killSecond } from "./player-state";

const MINUTE = 60;

/**
 * Passive income a player loses in `minute` (counted from 1) for the seconds
 * he is down in it: the share of his minute of farm that matches, rounded
 * down (plan 08, #528).
 */
export function lostInMinute(
	farm: number,
	died: number,
	back: number,
	minute: number,
): number {
	const from = max(died, (minute - 1) * MINUTE);
	const to = min(back, minute * MINUTE);
	if (to <= from) return 0;
	const total = farm * (to - from);
	return (total - (total % MINUTE)) / MINUTE;
}

const emptyLoss = () => ({ blue: ROLES.map(() => 0), red: ROLES.map(() => 0) });

/**
 * Seconds a roamer is away from his lane before his roam, within its minute:
 * his lane farms less that minute (plan 45, E6, V16). No pro measure exists;
 * half a minute of farm, and the roam asks him to be up for all of it.
 */
export const ROAM_AWAY = 30;

/** The roamer's time away from his lane, as a slot and `[from, to)` seconds of the game. */
export function awayOf(event: MatchEvent) {
	if (event.kind !== "roam" || event.roamer === undefined) return undefined;
	const to = (event.minute - 1) * MINUTE + event.second;
	const start = (event.minute - 1) * MINUTE;
	return {
		side: event.side,
		index: ROLES.indexOf(event.roamer),
		from: max(start, to - ROAM_AWAY),
		to,
	};
}

/** The minute (counted from 1) of a second of the game. */
const minuteOfSecond = (second: number) =>
	(second - (second % MINUTE)) / MINUTE + 1;

/**
 * What the kills of an event take at once: the seconds each victim is down in
 * the minute he dies in, and a roamer's seconds away from his lane (E6). A kill that spills into the next minute leaves all of
 * it to that minute (see `earnPassive`). Older kills, without `respawnAt`,
 * take nothing.
 */
export function deadNow(
	event: MatchEvent,
	slots: ReadonlyMap<string, Slot>,
	farm: readonly number[],
): Record<Side, number[]> {
	const lost = emptyLoss();
	const away = awayOf(event);
	if (away)
		lost[away.side][away.index] = lostInMinute(
			farm[away.index] as number,
			away.from,
			away.to,
			event.minute,
		);
	for (const kill of event.kills) {
		const slot = slots.get(kill.victim);
		if (!slot || kill.respawnAt === undefined) continue;
		const died = killSecond(event, kill);
		const minute = minuteOfSecond(died);
		if (minute !== event.minute) continue;
		lost[slot.side][slot.index] =
			(lost[slot.side][slot.index] as number) +
			lostInMinute(farm[slot.index] as number, died, kill.respawnAt, minute);
	}
	return lost;
}

interface Down {
	readonly side: Side;
	readonly index: number;
	readonly died: number;
	readonly back: number;
	/** The next minute whose slice has not been added yet. */
	next: number;
}

/**
 * Adds up what the kills take, minute by minute, as the state pays it. Asking
 * for later minutes only adds the new slices; asking for an earlier one starts
 * over.
 */
export function trackDown(
	slots: ReadonlyMap<string, Slot>,
	farm: readonly number[],
) {
	const downs: Down[] = [];
	let through = 0;
	let total = emptyLoss();
	return {
		add(event: MatchEvent) {
			const away = awayOf(event);
			if (away)
				downs.push({
					side: away.side,
					index: away.index,
					died: away.from,
					back: away.to,
					next: minuteOfSecond(away.from),
				});
			for (const kill of event.kills) {
				const slot = slots.get(kill.victim);
				if (!slot || kill.respawnAt === undefined) continue;
				const died = killSecond(event, kill);
				downs.push({
					side: slot.side,
					index: slot.index,
					died,
					back: kill.respawnAt,
					next: minuteOfSecond(died),
				});
			}
		},
		/** Everything taken through `minutes`. */
		through(minutes: number): Record<Side, number[]> {
			if (minutes < through) {
				total = emptyLoss();
				for (const down of downs) down.next = minuteOfSecond(down.died);
			}
			through = minutes;
			for (const down of downs) {
				for (; down.next <= minutes; down.next++) {
					total[down.side][down.index] =
						(total[down.side][down.index] as number) +
						lostInMinute(
							farm[down.index] as number,
							down.died,
							down.back,
							down.next,
						);
				}
			}
			return total;
		},
		/**
		 * The farm each player is up for in `[from, to)`, seconds of one minute:
		 * what the minute pays for seconds a game did not play (#1174).
		 */
		upIn(from: number, to: number): Record<Side, number[]> {
			const up = emptyLoss();
			if (to <= from) return up;
			for (const side of ["blue", "red"] as const)
				up[side] = farm.map((gold) => gold * (to - from));
			for (const down of downs) {
				const seconds = min(down.back, to) - max(down.died, from);
				if (seconds <= 0) continue;
				const gold = farm[down.index] as number;
				up[down.side][down.index] =
					(up[down.side][down.index] as number) - gold * seconds;
			}
			for (const side of ["blue", "red"] as const)
				up[side] = up[side].map((total) => (total - (total % MINUTE)) / MINUTE);
			return up;
		},
	};
}

/** Everything the kills of `events` take through `minutes`, as the state pays it. */
export function deadThrough(
	events: readonly MatchEvent[],
	slots: ReadonlyMap<string, Slot>,
	farm: readonly number[],
	minutes: number,
): Record<Side, number[]> {
	const down = trackDown(slots, farm);
	for (const event of events) down.add(event);
	return down.through(minutes);
}
