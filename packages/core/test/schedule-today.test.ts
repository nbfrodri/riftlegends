import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { matchSetup } from "../match/fixtures/setup";
import { matchContests, playMatch } from "../match/loop";
import { TODAY } from "../match/schedule";

// V3 of plan 45 (#1395): the calendar is a switch. With the fixed calendar
// of before E1, a game is the one main played, event for event.
it("V3 · with today's calendar, a game is the one before E1 byte for byte", () => {
	const text = readFileSync(
		new URL("./fixtures/schedule-today.golden", import.meta.url),
		"utf8",
	);
	const today = JSON.parse(text.slice(text.indexOf("\n") + 1));
	const { events } = playMatch(matchSetup({ seed: 42 }), matchContests(TODAY));
	expect(JSON.parse(JSON.stringify(events))).toEqual(today);
});
