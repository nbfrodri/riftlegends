import {
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffAttribute,
	type StaffRole,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { POSITION_WEIGHTS, positionLevel } from "./level";

// Plan 29, R1–R4: the level of a staff member in a position is the weighted
// integer mean of the attributes that position uses.

type Attributes = Record<StaffAttribute, number>;

const all = (value: number) =>
	Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, value])) as Attributes;

const rating = fc.integer({ min: 0, max: 100 });
const attributesArb: fc.Arbitrary<Attributes> = fc.record(
	Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, rating])) as Record<
		StaffAttribute,
		fc.Arbitrary<number>
	>,
);
const roleArb = fc.constantFrom(...STAFF_ROLES);
const attributeArb = fc.constantFrom(...STAFF_ATTRIBUTES);

const weightOf = (position: StaffRole, key: StaffAttribute) =>
	POSITION_WEIGHTS[position][key] ?? 0;

describe("weights of each position (R3, §3)", () => {
	it("weighs the attributes of the table of §3", () => {
		expect(POSITION_WEIGHTS).toEqual({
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
			psychologist: {
				motivation: 2,
				egoManagement: 2,
				composure: 2,
				recovery: 1,
				communication: 1,
			},
		});
	});
});

describe("positionLevel (R3)", () => {
	it.each(STAFF_ROLES)(
		"gives 100 with all at 100 and 0 with all at 0: %s",
		(position) => {
			expect(positionLevel(all(100), position)).toBe(100);
			expect(positionLevel(all(0), position)).toBe(0);
		},
	);

	it("is the weighted mean of the position's attributes", () => {
		// Head coach: the five of Draft weigh 2 (sum 10 of 19).
		const draft = {
			...all(0),
			metaReading: 80,
			preparation: 80,
			poolManagement: 80,
			creativity: 80,
			liveReading: 80,
		};
		expect(positionLevel(draft, "headCoach")).toBe(42); // 800 / 19 = 42.1
		expect(positionLevel(draft, "analyst")).toBe(40); // 320 / 8
		expect(positionLevel(draft, "psychologist")).toBe(0);
	});

	it("rounds half to even", () => {
		// Analyst: weights sum 8, so one point of weight 1 is 1/8.
		expect(positionLevel({ ...all(0), openMindedness: 4 }, "analyst")).toBe(0);
		expect(positionLevel({ ...all(0), openMindedness: 12 }, "analyst")).toBe(2);
		expect(positionLevel({ ...all(0), openMindedness: 20 }, "analyst")).toBe(2);
	});
});

describe("the position decides which attributes count (R1)", () => {
	it("ignores any attribute with weight 0 in the position", () => {
		fc.assert(
			fc.property(
				attributesArb,
				roleArb,
				attributeArb,
				rating,
				(attributes, position, key, value) => {
					fc.pre(weightOf(position, key) === 0);
					expect(positionLevel({ ...attributes, [key]: value }, position)).toBe(
						positionLevel(attributes, position),
					);
				},
			),
		);
	});

	it.each(STAFF_ROLES)("with all at 0 but one: %s", (position) => {
		for (const key of STAFF_ATTRIBUTES) {
			const level = positionLevel({ ...all(0), [key]: 100 }, position);
			expect(level > 0).toBe(weightOf(position, key) > 0);
		}
	});
});

describe("the level is monotonic (R2)", () => {
	it("never drops when an attribute goes up, in any position", () => {
		fc.assert(
			fc.property(
				attributesArb,
				attributeArb,
				fc.integer({ min: 1, max: 100 }),
				(attributes, key, step) => {
					const raised = {
						...attributes,
						[key]: attributes[key] + step > 100 ? 100 : attributes[key] + step,
					};
					for (const position of STAFF_ROLES) {
						expect(positionLevel(raised, position)).toBeGreaterThanOrEqual(
							positionLevel(attributes, position),
						);
					}
				},
			),
		);
	});

	it.each(STAFF_ROLES)("from 99 to 100: %s", (position) => {
		for (const key of STAFF_ATTRIBUTES) {
			expect(
				positionLevel({ ...all(99), [key]: 100 }, position),
			).toBeGreaterThanOrEqual(positionLevel(all(99), position));
		}
	});
});

describe("attributes, not the known role (R4)", () => {
	it("gives an analyst and a head coach with the same attributes the same level", () => {
		fc.assert(
			fc.property(attributesArb, roleArb, roleArb, (attributes, a, b) => {
				const first = { knownRole: { role: a }, attributes: { ...attributes } };
				const second = {
					knownRole: { role: b },
					attributes: { ...attributes },
				};
				for (const position of STAFF_ROLES) {
					expect(positionLevel(first.attributes, position)).toBe(
						positionLevel(second.attributes, position),
					);
				}
			}),
		);
	});
});
