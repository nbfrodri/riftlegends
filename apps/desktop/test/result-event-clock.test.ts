import { describe, expect, it } from "vitest";
import { eventClock } from "../src/renderer/draft/result-data";

// #1025: an event's minute is the one being played, so minute 20 starts at 19:00.
describe("eventClock", () => {
	it("shows an event of minute 20, second 18 at 19:18, like the match feed", () => {
		expect(eventClock({ minute: 20, second: 18 })).toBe("19:18");
	});

	it("shows the first second of the game at 0:00", () => {
		expect(eventClock({ minute: 1, second: 0 })).toBe("0:00");
	});
});
