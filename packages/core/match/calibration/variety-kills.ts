import type { MatchEvent, Side } from "@rift-legends/contracts";

// K68 and K69 of one game (plan 45, E4 and E5, #1398 and #1399), counted on
// the kills as the pros count them.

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
 * K68 of one game, as the pros count it: in a play under a tower, the deaths
 * of the tower's side are dive kills and the others', divers' deaths. The
 * tower is the side's that did not start the play (E4).
 */
export function divesOf(
	events: readonly MatchEvent[],
	sides: ReadonlyMap<string, Side>,
) {
	let diveKills = 0;
	let diverDeaths = 0;
	for (const e of events) {
		if (e.tier === undefined || !UNDER_TOWER.has(e.kind)) continue;
		const divers = e.initiator ?? e.side;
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
