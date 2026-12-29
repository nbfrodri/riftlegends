import type { Role } from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import {
	type Development,
	type DevelopmentInput,
	developPlayer,
} from "./development.ts";

/** A player in a past season (plan 53: legends and real free agents). */
export interface PastVersion
	extends Pick<DevelopmentInput, "peak" | "attributes" | "level"> {
	readonly role: Role;
	readonly birthDate: string;
	/** The season of these attributes. */
	readonly year: number;
	/** The last season that counts as competing; the one after still does. */
	readonly lastYear: number;
}

type Version = Pick<Development, "attributes" | "remainders" | "level">;

/**
 * The player in `season`, a year at a time from the past version (plan 53, C2
 * and R4). The years after the last games count as years without a team.
 */
export function currentVersion(player: PastVersion, season: number): Version {
	const { role, birthDate, peak, attributes, level, year, lastYear } = player;
	let version: Version = { attributes, remainders: {}, level };
	for (let next = year + 1; next <= season; next++) {
		const age = ageOn(birthDate, `${next}-01-01`);
		if (age === undefined) throw new Error("A past version needs a birth date");
		const { causes: _, ...developed } = developPlayer({
			...version,
			role,
			peak,
			age,
			trained: 0,
			idle: next - 1 > lastYear,
		});
		version = developed;
	}
	return version;
}
