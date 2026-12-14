import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, E6 (#1400): a roam is its own row, named in both languages.
const roam = {
	type: "match.event",
	game: 1,
	minute: 7,
	second: 34,
	kind: "roam",
	side: "blue",
	zone: "lane-bot",
	kills: [{ killer: "faker", victim: "keria", assists: ["gumayusi"] }],
	gold: { blue: 450, red: 0 },
	chance: 6400,
	causes: [{ key: "roaming", points: 30_000 }],
	roamer: "mid",
};

test.each([
	["es-ES", "Roam"],
	["en-US", "Roam"],
])("in %s a roam row says so", async (locale, heading) => {
	await renderInLocale(
		<EventFeed
			facts={[roam] as never}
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
