import { createI18n } from "@rift-legends/i18n";
import { expect, test } from "vitest";
import { windowText } from "../src/renderer/market/window-text";

// Until when the market is open, as the sidebar counts the days (#1884).

const i18n = await createI18n("en-US");
/** What it says on January 10, day 9 of the season. */
const when = (window: Parameters<typeof windowText>[0]["window"]) =>
	windowText(
		{ window, lockedBy: null },
		{ season: 2026, date: "2026-01-10" },
		i18n.t,
		"en",
	).when;

test("the last day is still a day to sign, and has its date", () => {
	expect(when({ status: "open", closes: 9 })).toBe("until January 10");
	expect(when({ status: "open", closes: 8 })).toBe("closes when you continue");
});

test("the day it opens has its date; one before the next day has not", () => {
	expect(when({ status: "closed", opens: 9 })).toBe("Opens January 10");
	expect(when({ status: "closed", opens: 8 })).toBe("Opens when you continue");
});
