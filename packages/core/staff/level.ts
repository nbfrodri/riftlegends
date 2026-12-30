import {
	STAFF_ATTRIBUTES,
	type StaffAttribute,
	type StaffRole,
} from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

// Plan 29, §3: the level of a person in a position. It reads only the
// attributes, never the known role (R4), so an analyst with a head coach's
// attributes is as good a head coach. The weights are data: calibration may
// change them without changing the rule.

type Weights = Readonly<Partial<Record<StaffAttribute, 1 | 2>>>;

/** Weight of each attribute in each position; the rest weigh 0. */
export const POSITION_WEIGHTS: Readonly<Record<StaffRole, Weights>> = {
	headCoach: {
		metaReading: 2,
		preparation: 2,
		poolManagement: 2,
		creativity: 2,
		liveReading: 2,
		gamePlan: 1,
		betweenGames: 1,
		tacticalPauses: 1,
		macro: 1,
		lateGame: 1,
		communication: 1,
		motivation: 1,
		egoManagement: 1,
		experience: 1,
	},
	assistantCoach: {
		preparation: 2,
		liveReading: 2,
		gamePlan: 2,
		betweenGames: 2,
		metaReading: 1,
		training: 1,
		analysis: 1,
	},
	analyst: {
		analysis: 2,
		preparation: 2,
		metaReading: 2,
		talentSpotting: 1,
		openMindedness: 1,
	},
	positionalCoach: {
		roleExpertise: 2,
		training: 2,
		youthDevelopment: 1,
		recovery: 1,
		communication: 1,
	},
	sportingDirector: { communication: 1, reputation: 1, analysis: 1 },
	psychologist: {
		motivation: 2,
		egoManagement: 2,
		composure: 2,
		recovery: 1,
		communication: 1,
	},
};

/** Weighted integer mean, 0 to 100, rounded half to even (R3). */
export function positionLevel(
	attributes: Readonly<Record<StaffAttribute, number>>,
	position: StaffRole,
): number {
	const weights = POSITION_WEIGHTS[position];
	let total = 0;
	let sum = 0;
	for (const key of STAFF_ATTRIBUTES) {
		const weight = weights[key] ?? 0;
		total += weight * attributes[key];
		sum += weight;
	}
	return roundHalfEven(total, sum);
}
