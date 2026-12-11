import { describe, expect, it } from "vitest";
import { seriesId, stageId } from "../index";

// #1359: one length limit per kind of id, the same in commands, facts, views
// and saved careers.

const ofLength = (length: number) => "s".repeat(length);

describe("id length limits (#1359)", () => {
	it("takes a series id of up to 256 characters", () => {
		expect(seriesId.safeParse(ofLength(256)).success).toBe(true);
		expect(seriesId.safeParse(ofLength(257)).success).toBe(false);
	});

	it("takes a stage id of up to 64 characters", () => {
		expect(stageId.safeParse(ofLength(64)).success).toBe(true);
		expect(stageId.safeParse(ofLength(65)).success).toBe(false);
	});
});
