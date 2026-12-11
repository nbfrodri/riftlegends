import { describe, expect, it } from "vitest";
import * as branded from "../ids";
import { seriesId, stageId } from "../index";

// #1359: one length limit per kind of id, the same in commands, facts, views,
// saved careers and the branded ids of plan 43.

const ofLength = (length: number) => "s".repeat(length);

describe("id length limits (#1359)", () => {
	it.each([
		["series", seriesId],
		["branded series", branded.seriesId],
	])("takes a %s id of up to 256 characters", (_, schema) => {
		expect(schema.safeParse(ofLength(256)).success).toBe(true);
		expect(schema.safeParse(ofLength(257)).success).toBe(false);
	});

	it.each([
		["stage", stageId],
		["branded stage", branded.stageId],
	])("takes a %s id of up to 64 characters", (_, schema) => {
		expect(schema.safeParse(ofLength(64)).success).toBe(true);
		expect(schema.safeParse(ofLength(65)).success).toBe(false);
	});
});
