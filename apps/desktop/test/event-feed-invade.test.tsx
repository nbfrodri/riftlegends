import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, E5 (#1399): an invade is its own row, named in both languages.
const invade = {
	type: "match.event",
	game: 1,
	minute: 2,
	second: 20,
	kind: "invade",
	side: "blue",
	zone: "jungle-red-bot",
	kills: [{ killer: "oner", victim: "keria", assists: ["faker"] }],
	gold: { blue: 450, red: 0 },
	chance: 6100,
	causes: [{ key: "skirmishing", points: 40_000 }],
};

test.each([
	["es-ES", "Invasión"],
	["en-US", "Invade"],
])("in %s an invade row says so", async (locale, heading) => {
	await renderInLocale(
		<EventFeed
			facts={[invade] as never}
			second={20 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		locale,
	);
	expect(
		screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
	).toEqual([heading]);
});
