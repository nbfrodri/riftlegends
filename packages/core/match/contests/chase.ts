import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { attribute } from "../attribution/attribute";
import { meleeSupport } from "../attribution/champion-weights";
import { fightVictims } from "../attribution/victim";
import type { MatchCause } from "../cause-keys";
import { withKills } from "../events";
import { isStanding } from "../player-state";
import { type MatchState, other } from "../state";
import type { ContestEvent } from "./contest";
import { roll } from "./contest";
import { fightPace } from "./fight-pace";
import { kill } from "./lane";

// The chases of #1926: from 14:00, a side with two or more players on their
// feet over the other goes after the ones left. Since #1983 it can kill more
// than one.

/**
 * What a chase adds to the chance of a hunt, per 10,000, by how many more
 * players the side has, and less for the last one standing, who runs. The
 * pros' rates per minute from 14:00 (plan 08).
 */
const CHASE = { two: 1700, more: 4700, lastOne: 3100 };

/**
 * Chance, per 10,000, that a chase that killed gets the next one too, by how
 * many more players the side had (#1983): what the pros' chases that kill two
 * or more (`timelines.json`, `k26.chases`) are over the ones the other
 * contests already give (plan 08).
 */
const AGAIN = { two: 3400, more: 4000 };

export interface Chase {
	readonly side: Side;
	/** What it adds to the chance of a hunt, per 10,000. */
	readonly chance: number;
	/** Chance, per 10,000, that it goes on after each kill. */
	readonly again: number;
}

/** Who a hunt gets first and its kills. */
interface Catch {
	readonly first: Role;
	readonly kills: ContestEvent["kills"];
}

/** What a hunt gets and the marks that say why. */
interface Caught extends Catch {
	readonly marks: readonly MatchCause[];
}

/** The mark of a hunt won by the side that was chasing: it says why there was one. */
const CHASED: MatchCause = { key: "chase", points: 0 };
/** The mark of a chase that killed more than one. */
const WENT_ON: MatchCause = { key: "chaseAgain", points: 0 };

/** Players of each side on their feet at `second`, those still in an exchange included. */
export function standing(
	state: MatchState,
	second: number,
): Record<Side, number> {
	const count = (side: Side) =>
		ROLES.filter((role) => isStanding(state[side].players[role], second))
			.length;
	return { blue: count("blue"), red: count("red") };
}

/** The side that hunts down the players the other has left, and how much more. */
export function chaseOf(up: Readonly<Record<Side, number>>): Chase | undefined {
	const lead = up.blue - up.red;
	if (lead > -2 && lead < 2) return undefined;
	const side: Side = lead > 0 ? "blue" : "red";
	if (lead === 2 || lead === -2)
		return { side, chance: CHASE.two, again: AGAIN.two };
	const last = up[other(side)] <= 1;
	return {
		side,
		chance: last ? CHASE.lastOne : CHASE.more,
		again: AGAIN.more,
	};
}

/**
 * How many a chase that got one of the `left` rivals kills: after each it goes
 * on or not, on its own stream, so no other draw of the hunt moves.
 */
function chaseKills(state: MatchState, { again }: Chase, left: number) {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(seed, SCOPES.match, game, state.minute, CONTEST_IDS.chase),
	);
	let kills = 1;
	while (kills < left && roll(rng, again)) kills++;
	return kills;
}

/**
 * The kills of `side` over `count` of the rivals `up`, told as those of a fight
 * won without a loss: who dies, who kills and the seconds between them. Drawn
 * from the streams of `contest`.
 */
export function killsOver(
	state: MatchState,
	side: Side,
	count: number,
	second: number,
	up: Readonly<Record<Side, readonly Role[]>>,
	contest: number,
) {
	const rival = other(side);
	const slot = (index: number) => ({ contest, event: 0, kill: index });
	const victims = fightVictims(state, rival, slot(0), up[rival], count);
	const { times } = fightPace(state, count, 0, second, {
		streak: false,
		ace: false,
		id: contest,
	});
	// Each kill of the side counts for who takes its next one (#1927).
	let counted = state;
	const kills = victims.map((victim, index) => {
		const { killer, assists } = attribute(
			counted,
			side,
			{ kind: "skirmish" },
			slot(index),
			up[side],
		);
		const done = kill(state, side, killer, victim, assists);
		counted = withKills(counted, [done.killer]);
		return { ...done, fightSecond: times[index] as number };
	});
	return { victims, kills, marks: meleeSupport(state, rival, victims) };
}

/**
 * The kills of a chase that goes on and gets two or more of the players `up`,
 * or none if it stops at one. The pros' count deaths this close as a fight.
 */
function chaseCasualties(
	state: MatchState,
	chase: Chase,
	second: number,
	up: Readonly<Record<Side, readonly Role[]>>,
): Caught | undefined {
	const { side } = chase;
	const count = chaseKills(state, chase, up[other(side)].length);
	if (count < 2) return undefined;
	const { victims, kills, marks } = killsOver(
		state,
		side,
		count,
		second,
		up,
		CONTEST_IDS.hunt,
	);
	return {
		first: victims[0] as Role,
		kills,
		marks: [CHASED, WENT_ON, ...marks],
	};
}

/**
 * What the hunt `winner` won gets, and the marks that say so: the `one` it
 * caught, or more if it was the side of the `chase` and it went on.
 */
export function caught(
	state: MatchState,
	chase: Chase | undefined,
	winner: Side,
	second: number,
	up: Readonly<Record<Side, readonly Role[]>>,
	one: Catch,
): Caught {
	const melee = meleeSupport(state, other(winner), [one.first]);
	if (chase?.side !== winner) return { ...one, marks: melee };
	const more = chaseCasualties(state, chase, second, up);
	return more ?? { ...one, marks: [CHASED, ...melee] };
}
