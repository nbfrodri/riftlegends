import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { max } from "../math";
import type { MatchCause } from "./cause-keys";
import { gameSecond, killSecond, type SidePlayers } from "./player-state";

/** Whether a side goes for the baron and the marks that say why, as it was when it chose. */
export interface BaronChoice {
	readonly goes: boolean;
	readonly why: readonly MatchCause[];
}

/**
 * The time a side has to press its numbers after a fight (plan 08, #530): the
 * winner took more players than he lost and chains objectives and structures
 * until the rival has as many up again. It may cross the minute.
 */
export interface ConversionWindow {
	readonly side: Side;
	/** Second of the game the next attempt starts at. */
	readonly at: number;
	/** First second of the game the rival is level with the winner again. */
	readonly until: number;
	/** Players the winner had up over the loser when the window opened. */
	readonly lead: number;
	/** Whether the first attempt, where the winner decides to go, was made. */
	readonly started: boolean;
	/** A siege of the nexus the rival no longer stops: it only takes what is left up to it (#1951). */
	readonly through?: boolean;
	/** A siege that goes through from a base still shut: it takes a lane on the way (#2073). */
	readonly closing?: boolean;
	/** The defenders who stood in its way at the nexus have already fallen or not (#2073). */
	readonly defended?: boolean;
	/** The winner is at the baron, which falls at `at` if nobody stops him (#2005). */
	readonly pit?: boolean;
	/** It is there from picking off a rival, with no fight won (#2073). */
	readonly picked?: boolean;
	/** Whether its side goes for the baron: it chooses once, by what it sees then (#2073). */
	readonly baron?: BaronChoice;
}

/** Deaths separated by at most this many seconds form one fight, as in the pro data (K20). */
export const FIGHT_GAP = 15;
/** Seconds after a fight's last death in which its winner converts it, as in the pro data (K20). */
export const CONVERSION_TIME = 60;

const upAt = (players: SidePlayers, second: number) =>
	ROLES.filter((role) => players[role].respawnAt <= second).length;

/** Players `side` has up over its rival at `second`. */
export const leadAt = (
	players: Record<Side, SidePlayers>,
	side: Side,
	second: number,
) =>
	upAt(players[side], second) -
	upAt(players[side === "blue" ? "red" : "blue"], second);

/** The fights of the players' last deaths, in order: when each starts and ends, its deaths and red's over blue's. */
function lastFights(players: Record<Side, SidePlayers>) {
	const deaths = (["blue", "red"] as const)
		.flatMap((side) =>
			ROLES.map((role) => ({ side, at: players[side][role].diedAt })),
		)
		.filter(({ at }) => at > 0)
		.sort((a, b) => a.at - b.at);
	const fights: {
		first: number;
		last: number;
		deaths: number;
		balance: number;
	}[] = [];
	for (const { side, at } of deaths) {
		const own = side === "red" ? 1 : -1;
		const current = fights.at(-1);
		if (current && at - current.last <= FIGHT_GAP) {
			current.last = at;
			current.deaths++;
			current.balance += own;
		} else fights.push({ first: at, last: at, deaths: 1, balance: own });
	}
	return fights;
}

/** The last run of deaths of the players, won or not. */
export const lastRun = (players: Record<Side, SidePlayers>) =>
	lastFights(players).at(-1);

/**
 * The winner of the last fight and when it started and ended, for the minute
 * after it at most (#1254); or none. A fight is any run of deaths, won by the
 * side that lost fewer, as in the pro data: `timeline-barons.ts` tells the same
 * seconds apart. Each player's last death is enough to tell it.
 */
export function wonFight(
	players: Record<Side, SidePlayers>,
	second: number,
): { side: Side; since: number; last: number } | null {
	const fight = lastFights(players)
		.filter(({ last, balance }) => last < second && balance !== 0)
		.at(-1);
	if (!fight || second > fight.last + CONVERSION_TIME) return null;
	const { first, last, balance } = fight;
	return { side: balance > 0 ? "blue" : "red", since: first, last };
}

/** As `wonFight`, only while its winner has more players up at `second`. */
export function pressesNumbers(
	players: Record<Side, SidePlayers>,
	second: number,
) {
	const fight = wonFight(players, second);
	return fight && leadAt(players, fight.side, second) > 0 ? fight : null;
}

/** Second of the game of a fight's last kill, or of the fight with none. */
export const fightEnd = (event: MatchEvent) =>
	event.kills.reduce(
		(latest, kill) => max(latest, killSecond(event, kill)),
		gameSecond(event.minute, event.second),
	);

/**
 * The window a fight leaves, from the players as the fight left them, or
 * `null` when the winner is not up more players than the loser.
 */
export function openWindow(
	players: Record<Side, SidePlayers>,
	event: MatchEvent,
	delay: number,
): ConversionWindow | null {
	const at = fightEnd(event) + delay;
	const winner = players[event.side];
	const loser = players[event.side === "blue" ? "red" : "blue"];
	const lead = leadAt(players, event.side, at);
	if (lead <= 0) return null;
	const returns = ROLES.flatMap((role) => [
		winner[role].respawnAt,
		loser[role].respawnAt,
	])
		.filter((second) => second > at)
		.sort((a, b) => a - b);
	const until = returns.find(
		(second) => upAt(loser, second) >= upAt(winner, second),
	);
	return until === undefined
		? null
		: { side: event.side, at, until, lead, started: false };
}
