import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { weighted } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { Lane, MatchState } from "../state";
import { ASSIST_BASE, KILL_BASE } from "./weights";

/** What kind of exchange a kill came from, which bounds who can take part. */
export type Engagement =
	| { kind: "duel"; lane: "top" | "mid" }
	| { kind: "duo" }
	| { kind: "gank"; lane: Lane }
	| { kind: "skirmish" }
	| { kind: "hunt" }
	| { kind: "teamfight" };

/** Where the kill is in the game: contest id, event and kill within the event. */
export interface KillSlot {
	readonly contest: number;
	readonly event: number;
	readonly kill: number;
}

/**
 * Weight of each assist count, from the smallest. Hunts, fights and ganks
 * take the pro kills with none to four assistants (E0, `timelines.json`,
 * `variety.assistCounts`; #1396); a count above the players who can help
 * gives them all. The lane duo keeps a balance constant that K6 (plan 08)
 * tunes.
 */
const HUNT_COUNTS = [569, 1866, 2247, 1812, 701];
const FIGHT_COUNTS = [1022, 3362, 7694, 11047, 6759];
const COUNTS = {
	duo: [5, 95],
	gank: [81, 1201, 1509, 448, 36],
	skirmish: FIGHT_COUNTS,
	hunt: HUNT_COUNTS,
	teamfight: FIGHT_COUNTS,
} as const;
type ByRole = Readonly<Record<Role, number>>;

/**
 * Who scores each kind of play, by role: the pro killers of the 1,721
 * timelines of 2026 (E0, `timelines.json`, `variety`; #1396). Hunts are the
 * single deaths from 14:00 (`single.from14Killers`), fights the moments of two
 * or more deaths from 14:00 (`fightKillers`) and ganks the gank kills in each
 * lane (`gankKillers`). Executions do not count.
 */
const HUNT_KILLERS: ByRole = {
	top: 1304,
	jungle: 1613,
	mid: 1937,
	bot: 2017,
	support: 324,
};
const FIGHT_KILLERS: ByRole = {
	top: 5869,
	jungle: 5695,
	mid: 7253,
	bot: 9901,
	support: 1166,
};
const GANK_KILLERS: Readonly<Record<Lane, ByRole>> = {
	top: { top: 314, jungle: 481, mid: 87, bot: 45, support: 18 },
	mid: { top: 20, jungle: 446, mid: 320, bot: 56, support: 44 },
	bot: { top: 33, jungle: 663, mid: 146, bot: 492, support: 110 },
};

/**
 * Who assists each kind of play, by role: the pro assistants of the same
 * kills (`single.from14Assists`, `fightAssists` and `gankAssists`; #1396).
 */
const HUNT_ASSISTS: ByRole = {
	top: 2203,
	jungle: 3357,
	mid: 2483,
	bot: 2131,
	support: 4426,
};
const FIGHT_ASSISTS: ByRole = {
	top: 13156,
	jungle: 16157,
	mid: 14185,
	bot: 12526,
	support: 22906,
};
const GANK_ASSISTS: Readonly<Record<Lane, ByRole>> = {
	top: { top: 490, jungle: 464, mid: 137, bot: 64, support: 234 },
	mid: { top: 35, jungle: 440, mid: 489, bot: 79, support: 360 },
	bot: { top: 43, jungle: 781, mid: 242, bot: 734, support: 1115 },
};

/**
 * The pro killers and assistants of a play, or none for a lane's own duel or
 * duo, which keep the team's weights.
 */
function proRoles(
	engagement: Engagement,
): { killers: ByRole; assists: ByRole } | undefined {
	switch (engagement.kind) {
		case "hunt":
			return { killers: HUNT_KILLERS, assists: HUNT_ASSISTS };
		case "skirmish":
		case "teamfight":
			return { killers: FIGHT_KILLERS, assists: FIGHT_ASSISTS };
		case "gank":
			return {
				killers: GANK_KILLERS[engagement.lane],
				assists: GANK_ASSISTS[engagement.lane],
			};
		default:
			return undefined;
	}
}

function local(engagement: Engagement): readonly Role[] {
	switch (engagement.kind) {
		case "duel":
			return [engagement.lane];
		case "duo":
			return ["bot", "support"];
		case "gank":
			return engagement.lane === "bot"
				? ["jungle", "bot", "support"]
				: ["jungle", engagement.lane];
		default:
			return ROLES;
	}
}

/** Picks one of `roles` by weight; returns it and the rest. */
function draw(
	rng: ReturnType<typeof createRng>,
	roles: readonly Role[],
	weight: (role: Role) => number,
) {
	const index = weighted(rng, roles.map(weight));
	return {
		role: roles[index] as Role,
		rest: roles.filter((_, i) => i !== index),
	};
}

/**
 * Chooses the author and the assistants of one kill scored by `side`: both
 * come from the roles of the engagement, by role, champion and attributes
 * (plan 08, R1). No role repeats within a kill. It draws from its own stream
 * `(seed, matchAttribution, game, minute, contest, event, kill)`, so it never
 * moves the draws that resolve the contest. `alive` limits it to the players
 * who are up (plan 08, #528): the caller makes sure the exchange has some.
 */
export function attribute(
	state: MatchState,
	side: Side,
	engagement: Engagement,
	slot: KillSlot,
	alive: readonly Role[] = ROLES,
	/** Who may assist: a player who just died still can (see `ASSIST_WINDOW`). */
	helpers: readonly Role[] = alive,
): { killer: Role; assists: Role[] } {
	const { seed, game } = state.context;
	const weights = state.context[side].attribution;
	const roles = local(engagement).filter((role) => alive.includes(role));
	if (engagement.kind === "duel") {
		return { killer: engagement.lane, assists: [] };
	}
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.matchAttribution,
			game,
			state.minute,
			slot.contest,
			slot.event,
			slot.kill,
		),
	);
	const gank = engagement.kind === "gank";
	// The pros' killers and assistants of the play by role, times each
	// player's own factor (his champion and attributes: his weight over its
	// role base).
	const pro = proRoles(engagement);
	const author = draw(rng, roles, (role) =>
		pro
			? (pro.killers[role] * weights[role].kill) / KILL_BASE[role]
			: weights[role].kill,
	);
	const asked = weighted(rng, [...COUNTS[engagement.kind]]);
	// A gank always brings the jungler into that lane. Reserve their assist
	// when the normal draw would omit them, keeping the size of the assist bag.
	const assists: Role[] = [];
	let rest = local(engagement).filter(
		(role) => role !== author.role && helpers.includes(role),
	);
	while (assists.length < asked && rest.length > 0) {
		const next = draw(rng, rest, (role) =>
			pro
				? (pro.assists[role] * weights[role].assist) / ASSIST_BASE[role]
				: weights[role].assist,
		);
		assists.push(next.role);
		rest = next.rest;
	}
	if (gank && author.role !== "jungle" && !assists.includes("jungle")) {
		// Takes the place of the last assist, or comes alone if the draw had none.
		if (assists.length > 0) assists[assists.length - 1] = "jungle";
		else assists.push("jungle");
	}
	return { killer: author.role, assists };
}
