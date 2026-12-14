import { ROLES, type Role } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";

/**
 * Who scores and who assists the hunts, fights and ganks, from the pro plays
 * of E0 (`pro-plays.json`; 1,721 timelines of 2026, #1396). Hunts
 * are the single deaths from 14:00, fights the moments of two or more deaths
 * from 14:00 and ganks the gank kills of each lane. Executions do not count.
 */
type ByRole = Readonly<Record<Role, number>>;

/** One set of assistants and how many pro kills (with the whole team able to assist) it had. */
interface AssistSet {
	readonly roles: readonly Role[];
	readonly kills: number;
}

export interface ProPlay {
	/** The killers by role. */
	readonly killers: ByRole;
	/** The sets of assistants by the killer's role. */
	readonly sets: Readonly<Record<Role, readonly AssistSet[]>>;
}

/**
 * The 16 sets of `killer`'s assistants: bit `i` of the index is the `i`-th of
 * the other four roles in the order of `ROLES`.
 */
function setsFor(killer: Role, counts: readonly number[]): AssistSet[] {
	const others = ROLES.filter((role) => role !== killer);
	return counts.map((kills, mask) => ({
		roles: others.filter((_, bit) => (mask >> bit) % 2 === 1),
		kills,
	}));
}

function setsOf(
	byKiller: Readonly<Record<Role, readonly number[]>>,
): ProPlay["sets"] {
	return {
		top: setsFor("top", byKiller.top),
		jungle: setsFor("jungle", byKiller.jungle),
		mid: setsFor("mid", byKiller.mid),
		bot: setsFor("bot", byKiller.bot),
		support: setsFor("support", byKiller.support),
	};
}

const { killers, assistSets, invades, roams } = plays;

export const HUNT: ProPlay = {
	killers: killers.hunt,
	sets: setsOf(assistSets.hunt),
};
export const FIGHT: ProPlay = {
	killers: killers.fight,
	sets: setsOf(assistSets.fight),
};
export const GANK: Readonly<Record<"top" | "mid" | "bot", ProPlay>> = {
	top: {
		killers: killers.gank["lane-top"],
		sets: setsOf(assistSets.gank["lane-top"]),
	},
	mid: {
		killers: killers.gank["lane-mid"],
		sets: setsOf(assistSets.gank["lane-mid"]),
	},
	bot: {
		killers: killers.gank["lane-bot"],
		sets: setsOf(assistSets.gank["lane-bot"]),
	},
};

/**
 * The invades (plan 45, E5): the pros' killers of the lone kills in the
 * victim's own jungle from 2:00 to 14:00, with the hunts' sets of assistants,
 * the lone kills the timelines give them for (#1399).
 */
export const INVADE: ProPlay = {
	killers: invades.killers,
	sets: setsOf(assistSets.hunt),
};

/**
 * The roams (plan 45, E6): the pros' killers of the roam kills without the
 * jungler, with the hunts' sets of assistants, as the invades (#1400).
 */
export const ROAM: ProPlay = {
	killers: roams.killers,
	sets: setsOf(assistSets.hunt),
};
