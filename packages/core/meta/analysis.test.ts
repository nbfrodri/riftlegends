import {
	STAFF_ATTRIBUTES,
	type StaffAttribute,
	type StaffMember,
	type StaffPositions,
	staffMember,
	staffPositions,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { min } from "../math/int";
import { metaAnalysis } from "./analysis";

// Plan 29, §4: the analysis of a team is the mean of Meta reading and
// Analysis of its best analyst or head coach (S1, S4, S5; plan 18, M22).

const member = (
	id: string,
	values: Partial<Record<StaffAttribute, number>>,
): StaffMember =>
	staffMember.parse({
		id,
		team: "T1",
		name: id,
		knownRole: { role: "psychologist" },
		attributes: Object.fromEntries(
			STAFF_ATTRIBUTES.map((key) => [key, values[key] ?? 0]),
		),
		languages: ["en"],
	});
const reader = (id: string, metaReading: number, analysis = metaReading) =>
	member(id, { metaReading, analysis });
const positions = (value: Record<string, unknown>): StaffPositions =>
	staffPositions.parse({ analysts: [], positionalCoaches: {}, ...value });

describe("metaAnalysis", () => {
	it("is the mean of Meta reading and Analysis, rounded half to even", () => {
		const staff = [reader("ana", 60, 81)];
		expect(metaAnalysis(positions({ analysts: ["ana"] }), staff)).toEqual({
			quality: 70,
			reader: { person: "ana", role: "analyst" },
		});
	});

	it("takes the best of the analysts and the head coach (S5)", () => {
		const staff = [reader("hc", 70), reader("a1", 40), reader("a2", 80)];
		const held = positions({ headCoach: "hc", analysts: ["a1", "a2"] });
		expect(metaAnalysis(held, staff).reader?.person).toBe("a2");
		const worse = positions({ headCoach: "hc", analysts: ["a1"] });
		expect(metaAnalysis(worse, staff)).toEqual({
			quality: 70,
			reader: { person: "hc", role: "headCoach" },
		});
	});

	it("names the first analyst on a tie", () => {
		const staff = [reader("hc", 70), reader("a1", 70), reader("a2", 70)];
		const held = positions({ headCoach: "hc", analysts: ["a1", "a2"] });
		expect(metaAnalysis(held, staff).reader?.person).toBe("a1");
	});

	it("reads the post, not the known role nor any other post", () => {
		const staff = [reader("psy", 90), reader("free", 95), reader("ast", 99)];
		const held = positions({ psychologist: "psy", assistantCoach: "ast" });
		expect(metaAnalysis(held, staff)).toEqual({ quality: 50 });
	});

	it("is 50 without a head coach or analysts (S4, M22)", () => {
		expect(metaAnalysis(positions({}), [])).toEqual({ quality: 50 });
	});

	it("counts a head coach worse than an empty post", () => {
		const held = positions({ headCoach: "hc" });
		expect(metaAnalysis(held, [reader("hc", 10)]).quality).toBe(10);
	});

	it("never falls when an attribute rises (S1)", async () => {
		const rating = fc.integer({ min: 0, max: 100 });
		await fc.assert(
			fc.property(rating, rating, rating, rating, (meta, data, rise, other) => {
				const held = positions({ headCoach: "hc", analysts: ["ana"] });
				const quality = (raised: number) =>
					metaAnalysis(held, [reader("hc", other), reader("ana", raised, data)])
						.quality;
				expect(quality(min(100, meta + rise))).toBeGreaterThanOrEqual(
					quality(meta),
				);
			}),
		);
	});
});
