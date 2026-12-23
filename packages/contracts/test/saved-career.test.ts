import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CLOSED_SEASON_CHECK, savedSeriesRecord } from "../saved-career";

describe("the check of a closed season's rows (#1966)", () => {
	/** The shape of the record in each version of the check, from the first. */
	const SHAPES = [
		"9778ec9643f672d21e391f65021c172c2010d70e49f4211952ad811c597a6d57",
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
