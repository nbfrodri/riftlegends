import siege from "../../content/real/pro-base.json";
import { drawFor, minuteDrawFor } from "./siege-chances";

// How often a siege of the nexus starts and what it ends in, from the pros'
// timelines (`pro-base.json`, `nexusSieges`, #1951). `nexus-siege` draws them.

const { starts, fights, won, quiet, numbers } = siege.nexusSieges;

const part = (buffed: boolean) => (buffed ? "buffed" : "alone");

/** The fewest defenders up a siege has against it without the numbers. */
const FEWEST = 3;
/** Sieges started for each draw won, per 10,000: by three, four and five defenders up (`drawFor`). More than one: windows start some too. */
const START_GOT = {
	alone: [14_050, 16_810, 17_280],
	buffed: [10_160, 12_770, 14_970],
} as const;
/** Fights at the base for each draw won, and quiet ends in the nexus, per 10,000 (`drawFor`). */
const FIGHT_GOT = { alone: 11_968, buffed: 11_148 } as const;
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
