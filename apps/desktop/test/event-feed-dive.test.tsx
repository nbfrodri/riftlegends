import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, E4 (#1398): a dive says whether it worked or the defender denied it.
const dive = {
	type: "match.event",
	game: 1,
	minute: 9,
	second: 12,
	kind: "dive",
	side: "red",
	initiator: "red",
	zone: "lane-bot",
	tier: 1,
	kills: [{ killer: "ruler", victim: "faker", assists: [] }],
	gold: { blue: 0, red: 300 },
	chance: 8800,
	causes: [{ key: "numbers", points: 40_000 }],
};
const denied = { ...dive, minute: 10, side: "blue", initiator: "red" };

test.each([
	["es-ES", ["Dive", "Dive frustrado"]],
	["en-US", ["Dive", "Dive denied"]],
])("in %s a dive row says whether it was denied", async (locale, headings) => {
	await renderInLocale(
		<EventFeed
			facts={[dive, denied] as never}
			second={20 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		locale,
	);
	expect(
		screen
			.getAllByRole("heading", { level: 3 })
			.map((h) => h.textContent)
			.sort(),
	).toEqual(headings);
});
