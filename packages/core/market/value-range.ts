import type { StaffMember, StaffPositions } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { clamp, max } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { postOf } from "../staff/positions";
import { type MarketValue, times } from "./factors";

const VACANT_QUALITY = 30;

/** Resolve once per team. The sporting director joins the comparison in #1621. */
export function appraiserQuality(
	positions: StaffPositions,
	members: readonly StaffMember[],
): number {
	let best: number | undefined;
	for (const { id, attributes } of members) {
		if (postOf(positions, id)?.role === "analyst") {
			best = max(best ?? 0, attributes.talentSpotting);
		}
	}
	return best ?? VACANT_QUALITY;
}

interface Appraisal {
	readonly careerSeed: number;
	readonly userTeam: string;
	readonly person: string;
	readonly year: number;
	readonly quality: number;
}

/** Draw a fraction of the radius so a new price or analyst keeps the same bias. */
function annualOffset(
	{ careerSeed, userTeam, person, year }: Appraisal,
	radius: number,
) {
	const teamId = idWords(userTeam);
	const personId = idWords(person);
	const seed = deriveSeed(
		careerSeed,
		SCOPES.valuation,
		teamId.length,
		...teamId,
		personId.length,
		...personId,
		year,
	);
	const rng = createRng(seed);
	// Even after dollar rounding, neither the midpoint nor an end is the value.
	const shift = clamp(times(radius, int(rng, 1, SCALE - 1)), 1, radius - 1);
	return int(rng, 0, 1) === 0 ? -shift : shift;
}

/** Plan 30 §8.2: 10% either side plus 25 basis points per missing point. */
export function valueRange(report: Appraisal, { value }: MarketValue<string>) {
	const radius = times(value, 1000 + 25 * (100 - report.quality));
	const center = value + annualOffset(report, radius);
	return { min: center - radius, max: center + radius };
}
