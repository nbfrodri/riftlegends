import type { StaffMember, StaffPositions } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { ceilDiv, idiv, roundHalfEven } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { bestAnalyst } from "../staff/analyst";
import { type MarketValue, times } from "./factors";

const VACANT_QUALITY = 30;

/** Who estimates the values for a team, if anybody. */
export const appraiserIn = (
	positions: StaffPositions,
	members: readonly StaffMember[],
) => bestAnalyst(positions, members, "talentSpotting");

/** Resolve once per team. The sporting director joins the comparison in #1621. */
export function appraiserQuality(
	positions: StaffPositions,
	members: readonly StaffMember[],
): number {
	return appraiserIn(positions, members)?.rating ?? VACANT_QUALITY;
}

interface Appraisal {
	readonly careerSeed: number;
	readonly userTeam: string;
	readonly person: string;
	readonly year: number;
	readonly quality: number;
}

/** Signed fraction of the half-width between the centre and the value, the
 * same all season: a new price or analyst keeps the bias. */
function annualDraw({ careerSeed, userTeam, person, year }: Appraisal) {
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
	const size = int(rng, 1, SCALE - 1);
	return int(rng, 0, 1) === 0 ? -size : size;
}

/**
 * The step the screens show, so that they get nothing finer: two decimals of a
 * million, one from $1M, or thousands. A range reads in millions once its top
 * reaches $100,000, and its bottom is then over $40,000 at any quality.
 */
const step = (dollars: number) =>
	dollars < 40_000 ? 1000 : dollars < 1_000_000 ? 10_000 : 100_000;

/** Plan 30 §8.2: 10% either side plus 25 basis points per missing point.
 * The percentage applies to the centre, not to the value: a width taken from
 * the value would give it away to anyone who knows the analyst's quality. */
export function valueRange(report: Appraisal, { value }: MarketValue<string>) {
	const rate = 1000 + 25 * (100 - report.quality);
	const center = roundHalfEven(
		value * SCALE,
		SCALE + times(rate, annualDraw(report)),
	);
	const low = idiv(center * (SCALE - rate), SCALE);
	const high = ceilDiv(center * (SCALE + rate), SCALE);
	return {
		min: low - (low % step(low)),
		max: ceilDiv(high, step(high)) * step(high),
	};
}
