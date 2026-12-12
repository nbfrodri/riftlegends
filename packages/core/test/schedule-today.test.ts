import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { matchSetup } from "../match/fixtures/setup";
import { matchContests, playMatch } from "../match/loop";
import { TODAY } from "../match/schedule";

// V3 of plan 45 (#1395): the calendar is a switch. With the fixed calendar
// of before E1, a game is this golden, event for event. E2's killers,
// assistants and conversion delay (#1396) change every game, so the golden
// is regenerated with the simulation, like the neutral ones.
it("V3 · with today's calendar, a game is the golden byte for byte", () => {
	const text = readFileSync(
		new URL("./fixtures/schedule-today.golden", import.meta.url),
		"utf8",
	);
	const today = JSON.parse(text.slice(text.indexOf("\n") + 1));
	const { events } = playMatch(matchSetup({ seed: 42 }), matchContests(TODAY));
	expect(JSON.parse(JSON.stringify(events))).toEqual(today);
});
