import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CLOSED_SEASON_CHECK, savedSeriesRecord } from "../saved-career";

describe("the check of a closed season's rows (#1966)", () => {
	// A career remembers the closed seasons it checked and by which version. If
	// this fails, the check changed: raise CLOSED_SEASON_CHECK with the digest.
	it("has a version of its own for each shape of the record", () => {
		const shape = JSON.stringify(z.toJSONSchema(savedSeriesRecord));
		const digest = createHash("sha256").update(shape).digest("hex");
		expect({ version: CLOSED_SEASON_CHECK, digest }).toEqual({
			version: 1,
			digest:
				"9778ec9643f672d21e391f65021c172c2010d70e49f4211952ad811c597a6d57",
		});
	});
});
