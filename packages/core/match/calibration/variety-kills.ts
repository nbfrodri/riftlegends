import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { LANES } from "../map-state";
import { ROAMERS } from "../roamers";

// K68 to K70 of one game (plan 45, E4 to E6, #1398 to #1400), counted on the
// kills as the pros count them.

/** 2:00: the deaths before it stand for the pros' level-1 deaths (K69, E5). */
const TWO = 2 * 60;
/** 14:00, in seconds of the game. */
const FOURTEEN = 14 * 60;

/** Kinds whose kills can be under a tower: their `tier` says so (E4). */
const UNDER_TOWER = new Set<MatchEvent["kind"]>([
	"gank",
	"lane",
	"kill",
	"fight",
	"dive",
]);

/**
 * The side that goes under a tower in a play marked with one: the one that
 * started a dive (E4) and the winner of any other play, under the loser's
 * tower. The `initiator` of a fight says nothing of its tower (#355).
 */
export const diversOf = (e: MatchEvent): Side =>
	e.kind === "dive" ? (e.initiator ?? e.side) : e.side;

/**
 * K68 of one game, as the pros count it: in a play under a tower, the deaths
 * of the tower's side are dive kills and the others', divers' deaths. The
 * tower is the other side's (`diversOf`).
 */
export function divesOf(
	events: readonly MatchEvent[],
	sides: ReadonlyMap<string, Side>,
) {
	let diveKills = 0;
	let diverDeaths = 0;
	for (const e of events) {
		if (e.tier === undefined || !UNDER_TOWER.has(e.kind)) continue;
		const divers = diversOf(e);
		for (const k of e.kills) {
			if (sides.get(k.victim) === divers) diverDeaths++;
			else diveKills++;
		}
	}
	return { diveKills, diverDeaths };
}

/**
 * K69 of one game (E5): the deaths before 2:00, and the kills before 14:00
 * in the victim's own jungle, of any kind of play, as the pros count them.
 */
export function invadesOf(
	events: readonly MatchEvent[],
	sides: ReadonlyMap<string, Side>,
) {
	let deathsBefore2 = 0;
	let ownJungleKills = 0;
	for (const e of events)
		for (const k of e.kills) {
			const second = (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0);
			if (second < TWO) deathsBefore2++;
			if (
				second < FOURTEEN &&
				e.zone.startsWith(`jungle-${sides.get(k.victim)}-`)
			)
				ownJungleKills++;
		}
	return { deathsBefore2, ownJungleKills };
}

/** The roles that roam into each lane zone (E6). */
const ROAMING: Readonly<Record<string, readonly Role[]>> = Object.fromEntries(
	LANES.map((lane) => [`lane-${lane}`, ROAMERS[lane]]),
);

/**
 * K70 of one game (E6, user 13-12): the kills before 14:00 in a lane with the
 * killer's mid (top or bot) or support (top or mid) as author or assistant,
 * of any kind of play, as the pros count them.
 */
export function roamKillsOf(
	events: readonly MatchEvent[],
	roles: ReadonlyMap<string, Role>,
	sides: ReadonlyMap<string, Side>,
) {
	let roamKills = 0;
	for (const e of events) {
		const roaming = ROAMING[e.zone];
		if (!roaming) continue;
		for (const k of e.kills) {
			const second = (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0);
			if (second >= FOURTEEN) continue;
			const victim = sides.get(k.victim);
			const helped = [k.killer, ...k.assists].some(
				(id) =>
					sides.get(id) !== victim && roaming.includes(roles.get(id) as Role),
			);
			if (helped) roamKills++;
		}
	}
	return roamKills;
}
