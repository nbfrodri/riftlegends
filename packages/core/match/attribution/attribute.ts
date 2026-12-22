import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { idiv, min } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { LANERS } from "../map-state";
import { ROAMERS } from "../roamers";
import type { Lane, MatchState } from "../state";
import { FIGHT, GANK, HUNT, INVADE, type ProPlay, ROAM } from "./pro-plays";
import { KILL_BASE } from "./weights";

/** What kind of exchange a kill came from, which bounds who can take part. */
export type Engagement =
	| { kind: "duel"; lane: "top" | "mid" }
	| { kind: "duo" }
	| { kind: "gank"; lane: Lane }
	| { kind: "skirmish" }
	| { kind: "hunt" }
	| { kind: "invade" }
	| { kind: "roam"; lane: Lane; roamer: Role }
	| { kind: "teamfight" };

/** Where the kill is in the game: contest id, event and kill within the event. */
export interface KillSlot {
	readonly contest: number;
	readonly event: number;
	readonly kill: number;
}

/**
 * Weight of each assist count of the lane duo, from none: a balance constant
 * that K6 (plan 08) tunes. Hunts, fights and ganks draw their whole set of
 * assistants from the pros' (#1396).
 */
const DUO_COUNTS = [5, 95];

/**
 * Who takes a team's next kill, per 1,000: more often the more kills he has,
 * from 0 to 7 or more, and each role by what is not owed to them, so its share
 * of the game's kills stays near the pros' (`timelines.json`, `kills.weights`;
 * #540). The kills of a contest count once it is over. The played curve is
 * steeper than the pros': #1927 refits it.
 */
const { kills: BY_KILLS, roles: BY_ROLE } = timelines.kills.weights;

/** The pro play behind a kill, or none for a lane's own duel or duo. */
function proPlay(engagement: Engagement): ProPlay | undefined {
	switch (engagement.kind) {
		case "hunt":
			return HUNT;
		case "invade":
			return INVADE;
		case "roam":
			return ROAM;
		case "skirmish":
		case "teamfight":
			return FIGHT;
		case "gank":
			return GANK[engagement.lane];
		default:
			return undefined;
	}
}

/**
 * One of the pros' sets of assistants for `killer`, by how many kills it had
 * when the whole team could assist, without the players who cannot help now
 * (dead for longer than `ASSIST_WINDOW`, or outside the play): a set of four
 * with one of them down gives three (#1396).
 */
function drawSet(
	rng: ReturnType<typeof createRng>,
	play: ProPlay,
	killer: Role,
	can: readonly Role[],
): Role[] {
	const sets = play.sets[killer];
	if (!sets.some((set) => set.kills > 0)) return [];
	const set =
		sets[
			weighted(
				rng,
				sets.map((s) => s.kills),
			)
		];
	return (set?.roles ?? []).filter((role) => can.includes(role));
}

/**
 * Who can take part in a gank: the jungler, then the lane's laners and, as in
 * the pros' gank sets, the roamer who comes too, in `ROLES` order (plan 45,
 * E6, D2, user 13-12).
 */
const gankRoles = (lane: Lane): readonly Role[] => [
	"jungle",
	...ROLES.filter(
		(role) => LANERS[lane].includes(role) || ROAMERS[lane].includes(role),
	),
];
const GANK_ROLES: Readonly<Record<Lane, readonly Role[]>> = {
	top: gankRoles("top"),
	mid: gankRoles("mid"),
	bot: gankRoles("bot"),
};

function local(engagement: Engagement): readonly Role[] {
	switch (engagement.kind) {
		case "duel":
			return [engagement.lane];
		case "duo":
			return ["bot", "support"];
		case "gank":
			return GANK_ROLES[engagement.lane];
		case "roam":
			return [...LANERS[engagement.lane], engagement.roamer];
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

/** The duo's assistant, if any, by the team's assist weights. */
function duoAssists(
	rng: ReturnType<typeof createRng>,
	can: readonly Role[],
	weight: (role: Role) => number,
): Role[] {
	const asked = weighted(rng, DUO_COUNTS);
	const assists: Role[] = [];
	let rest = can;
	while (assists.length < asked && rest.length > 0) {
		const next = draw(rng, rest, weight);
		assists.push(next.role);
		rest = next.rest;
	}
	return assists;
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
	// The pros' killers of the play by role, times each player's own factor
	// (his champion and attributes: his weight over its role base) and the one
	// of the kills he already has.
	const pro = proPlay(engagement);
	const { players } = state.context[side];
	const form = (role: Role) => {
		const kills = state.plays.kills.get(players[role]) ?? 0;
		const more = BY_KILLS[min(kills, BY_KILLS.length - 1)] ?? 0;
		return idiv(more * BY_ROLE[role], 1000);
	};
	const author = draw(
		rng,
		roles,
		(role) =>
			form(role) *
			(pro
				? idiv(pro.killers[role] * weights[role].kill, KILL_BASE[role])
				: weights[role].kill),
	);
	const can = local(engagement).filter(
		(role) => role !== author.role && helpers.includes(role),
	);
	const assists = pro
		? drawSet(rng, pro, author.role, can)
		: duoAssists(rng, can, (role) => weights[role].assist);
	// A gank always brings the jungler into that lane, and a roam its roamer:
	// if no set could have him, he takes the place of the last assist, or
	// comes alone.
	const bound = gank
		? "jungle"
		: engagement.kind === "roam"
			? engagement.roamer
			: undefined;
	if (bound && author.role !== bound && !assists.includes(bound)) {
		if (assists.length > 0) assists[assists.length - 1] = bound;
		else assists.push(bound);
	}
	return { killer: author.role, assists };
}
