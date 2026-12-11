import { ROLES, type Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";

/**
 * Who scores and who assists the hunts, fights and ganks, from the pro plays
 * of E0 (`timelines.json`, `variety`; 1,721 timelines of 2026, #1396). Hunts
 * are the single deaths from 14:00, fights the moments of two or more deaths
 * from 14:00 and ganks the gank kills of each lane. Executions do not count.
 */
type ByRole = Readonly<Record<Role, number>>;

/** One set of assistants and how many pro kills it had. */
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

/** "jungle+support" to its roles in the order of `ROLES`; "none" to none. */
const rolesOf = (key: string) => {
	const parts = key.split("+");
	return ROLES.filter((role) => parts.includes(role));
};

/** The sets in a fixed order (by key), so a draw does not hang on the file's. */
function setsOf(
	byKiller: Readonly<Record<Role, Readonly<Record<string, number>>>>,
): ProPlay["sets"] {
	const parse = (sets: Readonly<Record<string, number>>) =>
		Object.keys(sets)
			.sort()
			.map((key) => ({ roles: rolesOf(key), kills: sets[key] ?? 0 }));
	return {
		top: parse(byKiller.top),
		jungle: parse(byKiller.jungle),
		mid: parse(byKiller.mid),
		bot: parse(byKiller.bot),
		support: parse(byKiller.support),
	};
}

const { variety } = timelines;
const { assistSets } = variety;

export const HUNT: ProPlay = {
	killers: variety.single.from14Killers,
	sets: setsOf(assistSets.hunt),
};
export const FIGHT: ProPlay = {
	killers: variety.fightKillers,
	sets: setsOf(assistSets.fight),
};
export const GANK: Readonly<Record<"top" | "mid" | "bot", ProPlay>> = {
	top: {
		killers: variety.gankKillers["lane-top"],
		sets: setsOf(assistSets.gank["lane-top"]),
	},
	mid: {
		killers: variety.gankKillers["lane-mid"],
		sets: setsOf(assistSets.gank["lane-mid"]),
	},
	bot: {
		killers: variety.gankKillers["lane-bot"],
		sets: setsOf(assistSets.gank["lane-bot"]),
	},
};
