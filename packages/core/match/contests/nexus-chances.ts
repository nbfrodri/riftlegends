import siege from "../../content/real/pro-base.json";
import { drawFor, minuteDrawFor } from "./siege-chances";

// How often a siege of the nexus starts and what it ends in, from the pros'
// timelines (`pro-base.json`, `nexusSieges`, #1951). `nexus-siege` draws them.

const { starts, fights, won, quiet, numbers } = siege.nexusSieges;

const part = (buffed: boolean) => (buffed ? "buffed" : "alone");

/** The fewest defenders up a siege has against it without the numbers. */
const FEWEST = 3;
/**
 * Sieges started for each draw won, per 10,000: by three, four and five
 * defenders up (`drawFor`). More than one: windows start some too.
 *
 * Started: alone, 106 in 14,788 s, 180 in 50,464 and 104 in 166,724, which
 * measure 14,866 ± 1444, 21,487 ± 1602 and 17,327 ± 1699; with the baron, 81
 * in 7674 s, 233 in 22,500 and 200 in 67,529: 9522 ± 1058, 12,901 ± 845 and
 * 13,680 ± 967. The second was 16,810; after, 149 in 50,959 s, 0.18 a minute
 * against the pros' 0.17.
 */
const START_GOT = {
	alone: [14_050, 21_487, 17_280],
	buffed: [10_160, 12_770, 14_970],
} as const;
/**
 * Fights at the base for each draw won, and quiet ends in the nexus, per
 * 10,000 (`drawFor`). More than one: the other fights and pushes of those
 * seconds count too.
 *
 * Fought: 241 of 390 sieges alone and 368 of 514 with the baron, which measure
 * 13,148 ± 523 and 11,739 ± 326. Quiet ones that ended the game: 59 of 149
 * and 83 of 146, 15,999 ± 1619 and 10,648 ± 768. The first was 11,968; after,
 * 222 of 371, 60 % against the pros' 56 % of 144.
 */
const FIGHT_GOT = { alone: 13_148, buffed: 11_148 } as const;
const QUIET_GOT = { alone: 13_468, buffed: 10_768 } as const;

/**
 * Chance, per 10,000, that an even side starts a siege of the nexus this
 * minute with an inhibitor down and `defenders` up against it: the pros' per
 * minute, 0.41, 0.17 and 0.04 by three, four and five, and 0.68, 0.62 and 0.19
 * with the baron's buff.
 */
export function nexusSiegeChance(defenders: number, buffed: boolean) {
	const index = defenders - FEWEST;
	const counts = starts[part(buffed)][index];
	return counts ? minuteDrawFor(counts, START_GOT[part(buffed)][index]) : 0;
}

/** Chance, per 10,000, that the defenders of a siege turn it into a fight at the base. */
export const baseFightChance = (buffed: boolean) =>
	drawFor(fights[part(buffed)], FIGHT_GOT[part(buffed)]);

/** Chance, per 10,000, that a siege they do not fight ends in the nexus. */
export const quietEndChance = (buffed: boolean) =>
	drawFor(quiet[part(buffed)], QUIET_GOT[part(buffed)]);

/** Chance, per 10,000, that the besieger ends the game after winning that fight. */
export const wonEndChance = (buffed: boolean) => drawFor(won[part(buffed)]);

/** Chance, per 10,000, that a siege with the numbers ends in the nexus: if they last until it would fall, or not. */
export const numbersEndChance = (lasting: boolean) =>
	drawFor(numbers[lasting ? "long" : "short"]);
