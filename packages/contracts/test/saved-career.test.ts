import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CLOSED_SEASON_CHECK, savedSeriesRecord } from "../saved-career";

describe("the check of a closed season's rows (#1966)", () => {
	/** The shape of the record in each version of the check, from the first. */
	const SHAPES = [
		"9778ec9643f672d21e391f65021c172c2010d70e49f4211952ad811c597a6d57",
		"f1293f9031bc7436f5538b2425c81daf525890af2ecbff505c8cd27d82c51ee7",
	];

	// A career remembers the closed seasons it checked and by which version. If
	// this fails, the record changed: raise CLOSED_SEASON_CHECK and add its
	// shape at the end. Never edit an earlier one.
	it("has a version of its own for each shape of the record", () => {
		const shape = JSON.stringify(z.toJSONSchema(savedSeriesRecord));
		expect(createHash("sha256").update(shape).digest("hex")).toBe(
			SHAPES[CLOSED_SEASON_CHECK - 1],
		);
		expect(SHAPES).toHaveLength(CLOSED_SEASON_CHECK);
	});
});

it("takes only chemistry a pair can have from a saved series (#1650)", () => {
	const record = {
		id: "s",
		competition: "LCK",
		stage: "groups",
		day: 1,
		teams: ["T1", "Gen.G"],
		score: [1, 0],
		winner: "T1",
		seed: 1,
	};
	const read = (pairValues?: unknown) =>
		savedSeriesRecord.safeParse({
			...record,
			...(pairValues !== undefined && { pairValues }),
		}).success;
	expect([undefined, [], [40, 75, 100, 40, 0, 71]].map(read)).toEqual([
		true,
		true,
		true,
	]);
	expect(
		[[101], [-1], [40.5], ["40"], {}, [1, 1, 1, 1, 1, 1, 1]].map(read),
	).toEqual(Array(6).fill(false));
});
