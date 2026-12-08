import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { idiv } from "../math/int";
import type { Slot } from "./economy";
import type { MatchState } from "./state";

/**
 * Experience and level of each player (plan 08, #338): it farms by role
 * every minute alive, and kills, assists and objectives add to it.
 */

type Experience = MatchContent["rules"]["experience"];

/** Highest level of a champion. */
export const MAX_LEVEL = 18;

/** Level of a player with `xp` experience: 1 plus each level of the table it reaches. */
export function levelOf(xp: number, levels: Experience["levels"]): number {
	let level = 1;
	for (const total of levels) {
		if (xp < total || level === MAX_LEVEL) break;
		level += 1;
	}
	return level;
}

/** Experience each role farms in a minute alive, in `ROLES` order. */
export const farmExperience = (experience: Experience): number[] =>
	ROLES.map((role) => experience.farm[role]);

const OBJECTIVES = new Set<MatchEvent["kind"]>([
	"grub",
	"dragon",
	"herald",
	"baron",
	"elder",
]);

/**
 * Experience each player earned in one event, by side and role, without the
 * farm of the minute: kills and assists by the victim's level, objectives to
 * the five of the side that took them.
 */
export function experienceOfEvent(
	event: MatchEvent,
	slots: ReadonlyMap<string, Slot>,
	experience: Experience,
	levelOf: (player: string) => number,
): Record<Side, number[]> {
	const earned = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	const pay = (slot: Slot | undefined, amount: number) => {
		if (slot)
			earned[slot.side][slot.index] =
				(earned[slot.side][slot.index] as number) + amount;
	};
	for (const kill of event.kills) {
		const level = levelOf(kill.victim);
		pay(slots.get(kill.killer), experience.kill * level);
		// One bag per kill, split among the assistants; the first takes the rest.
		const bag = experience.assist * level;
		const share = idiv(bag, kill.assists.length || 1);
		kill.assists.forEach((id, index) => {
			pay(
				slots.get(id),
				index === 0 ? bag - share * (kill.assists.length - 1) : share,
			);
		});
	}
	if (OBJECTIVES.has(event.kind)) {
		const kind = event.kind as keyof Experience["objectives"];
		const each = experience.objectives[kind];
		for (const side of ["blue", "red"] as const) {
			// Grubs come in a group: each side earns for the ones it took.
			const taken = event.grubs
				? event.grubs[side]
				: side === event.side
					? 1
					: 0;
			earned[side] = earned[side].map((xp) => xp + each * taken);
		}
	}
	return earned;
}

/** Level of a player now (#338). */
export const levelIn = (state: MatchState, side: Side, role: Role): number =>
	levelOf(
		state[side].xp[ROLES.indexOf(role)] ?? 0,
		state.context.rules.experience.levels,
	);

/** Level of each player by id, as the state has it now. */
export const levelsOf =
	(state: MatchState) =>
	(player: string): number => {
		const slot = state.context.slots.get(player);
		return slot ? levelIn(state, slot.side, ROLES[slot.index] as Role) : 1;
	};

const MINUTE = 60;

/** Seconds of `[from, to)` inside `[start, end)`. */
const overlap = (from: number, to: number, start: number, end: number) => {
	const a = from > start ? from : start;
	const b = to < end ? to : end;
	return b > a ? b - a : 0;
};

/**
 * Experience of both sides once `minute` has been played (#338): each player
 * farms the seconds he was up in it, until `end` (the second the nexus fell,
 * 60 otherwise). It comes as the minute ends, when every death of the minute
 * is known, so a death never takes back a level.
 */
export function earnFarm(
	before: MatchState,
	after: MatchState,
	events: readonly MatchEvent[],
	minute: number,
	end: number,
): Record<Side, number[]> {
	const { slots, farmXp } = after.context;
	const start = (minute - 1) * MINUTE;
	const stop = start + end;
	const down = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	for (const side of ["blue", "red"] as const) {
		ROLES.forEach((role, i) => {
			const { diedAt, respawnAt } = before[side].players[role];
			down[side][i] = overlap(diedAt, respawnAt, start, stop);
		});
	}
	for (const event of events) {
		for (const kill of event.kills) {
			const slot = slots.get(kill.victim);
			if (!slot || kill.respawnAt === undefined) continue;
			const died =
				(event.minute - 1) * MINUTE + event.second + (kill.fightSecond ?? 0);
			down[slot.side][slot.index] =
				(down[slot.side][slot.index] as number) +
				overlap(died, kill.respawnAt, start, stop);
		}
	}
	const side = (which: Side) =>
		after[which].xp.map((xp, i) => {
			const up = end - (down[which][i] as number);
			const farmed = (farmXp[i] as number) * (up > 0 ? up : 0);
			return xp + (farmed - (farmed % MINUTE)) / MINUTE;
		});
	return { blue: side("blue"), red: side("red") };
}

/**
 * Experience of both sides after one event (#338): kills and assists by the
 * victim's level before it, and objectives. The farm comes as the minute ends.
 */
export function markExperience(
	state: MatchState,
	event: MatchEvent,
): Record<Side, number[]> {
	const { slots, rules } = state.context;
	const earned = experienceOfEvent(
		event,
		slots,
		rules.experience,
		levelsOf(state),
	);
	const side = (which: Side) =>
		state[which].xp.map((xp, i) => xp + (earned[which][i] as number));
	return { blue: side("blue"), red: side("red") };
}
