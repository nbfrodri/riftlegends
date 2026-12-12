import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const fall = (
	second: number,
	kind: "tower" | "inhibitor",
	zone: string,
	tier?: number,
) => ({
	type: "match.event",
	game: 1,
	minute: 20,
	second,
	kind,
	side: "blue",
	zone,
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...(tier === undefined ? {} : { tier }),
});

// Oldest first; the feed lists the newest on top.
const facts = [
	fall(1, "tower", "lane-top", 1),
	fall(2, "tower", "lane-mid", 2),
	fall(3, "tower", "lane-bot", 3),
	fall(4, "inhibitor", "lane-bot"),
	fall(5, "tower", "base-red", 4),
];

test.each([
	[
		"es-ES",
		[
			"Torre del nexo",
			"Inhibidor de Bot",
			"Torre de base de Bot",
			"Torre interior de Mid",
			"Torre exterior de Top",
		],
	],
	[
		"en-US",
		[
			"Nexus tower",
			"Bot inhibitor",
			"Base Bot tower",
			"Inner Mid tower",
			"Outer Top tower",
		],
	],
])(
	"#1274: in %s each structure names its tier and lane",
	async (locale, names) => {
		await renderInLocale(
			<EventFeed
				facts={facts as never}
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
		).toEqual(names);
	},
);
