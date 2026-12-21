import type {
	Drake,
	MatchContent,
	MatchEvent,
	Side,
} from "@rift-legends/contracts";
import { gameSecond } from "./player-state";

/** Minutes each buff lasts after its objective falls. */
export const BUFF_MINUTES = { herald: 2, baron: 3, elder: 2 } as const;
/** The counter each buffing objective adds to. */
const TAKEN = { herald: "heralds", baron: "barons", elder: "elders" } as const;

type Objective = "dragon" | "herald" | "baron" | "elder";

/** A side's dragons that complete its soul and end the dragons. */
const SOUL = 4;

/** Void grubs in the one group; with all of them a side gets the voidmites. */
export const GRUBS = 3;

export interface SideObjectives {
	/** The elements of the dragons this side has taken, in order (#910). */
	readonly drakes: readonly Drake[];
	/** Void grubs this side has taken; the stacks never wear off. */
	readonly grubs: number;
	/** Objectives this side has taken. */
	readonly heralds: number;
	readonly barons: number;
	readonly elders: number;
	/** Minute each buff wears off; 0 if the side never had it. */
	readonly buffs: Readonly<Record<keyof typeof BUFF_MINUTES, number>>;
}

/**
 * The element of a side's soul, that of the dragon that completes it: the
 * map's. None without a soul.
 */
export const soulOf = ({ drakes }: Pick<SideObjectives, "drakes">) =>
	drakes[SOUL - 1];

/** Whether a side has its soul, which ends the dragons. */
export const soulTaken = ({
	blue,
	red,
}: Readonly<Record<Side, Pick<SideObjectives, "drakes">>>) =>
	(soulOf(blue) ?? soulOf(red)) !== undefined;

/**
 * Second of the game from which each objective can be taken (#904): its
 * spawn, then the second it was taken plus its respawn. The elder has no spawn
 * of its own: the soul sets it (#905), and without a soul it is never read.
 */
export type ObjectiveTimers = Readonly<Record<Objective | "grub", number>>;

/** The minute in which `seconds` ends: 61 seconds of play are 2 minutes. */
export const minuteOf = (seconds: number) =>
	(seconds + 59 - ((seconds + 59) % 60)) / 60;

export function startObjectives(
	objectives: MatchContent["rules"]["objectives"],
): ObjectiveTimers {
	return {
		grub: objectives.grub.first,
		dragon: objectives.dragon.first,
		herald: objectives.herald.first,
		baron: objectives.baron.first,
		elder: 0,
	};
}

export function markObjective<T extends SideObjectives>(
	won: T,
	lost: T,
	objectives: ObjectiveTimers,
	e: MatchEvent,
	loserSide: Side,
	rules: MatchContent["rules"]["objectives"],
) {
	// Back from the second it was taken, not from its minute (#904).
	const back = (kind: "dragon" | "baron" | "elder") =>
		gameSecond(e.minute, e.second) + rules[kind].respawn;
	const respawn = (kind: "dragon" | "baron" | "elder") => ({
		...objectives,
		[kind]: back(kind),
	});
	const buff = (kind: keyof typeof BUFF_MINUTES) => ({
		...won.buffs,
		[kind]: e.minute + BUFF_MINUTES[kind],
	});
	switch (e.kind) {
		case "grub":
			// One group, so there is nothing to respawn; a split gives the
			// other side its share.
			won = { ...won, grubs: won.grubs + (e.grubs?.[e.side] ?? 0) };
			lost = { ...lost, grubs: lost.grubs + (e.grubs?.[loserSide] ?? 0) };
			break;
		case "dragon":
			if (!e.drake) throw new Error("A dragon was taken without its drake");
			won = { ...won, drakes: [...won.drakes, e.drake] };
			objectives = respawn("dragon");
			// The soul ends the dragons; the elder comes as long after it as
			// after an elder taken (#905).
			if (soulOf(won)) objectives = { ...objectives, elder: back("elder") };
			break;
		case "herald":
		case "baron":
		case "elder":
			won = {
				...won,
				[TAKEN[e.kind]]: won[TAKEN[e.kind]] + 1,
				buffs: buff(e.kind),
			};
			// The herald comes once: taken, it is gone.
			if (e.kind !== "herald") objectives = respawn(e.kind);
			break;
	}
	return { won, lost, objectives };
}
