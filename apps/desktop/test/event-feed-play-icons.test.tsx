import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, V22 (#1401): each new play's row carries the icon of its map mark;
// the heading still reads only its name.
const event = {
	type: "match.event",
	game: 1,
	second: 0,
	side: "blue",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
} as const;
const facts = [
	{ ...event, minute: 15, kind: "kill", zone: "lane-top" },
	{ ...event, minute: 14, kind: "siege", zone: "lane-bot", tier: 1 },
	{ ...event, minute: 13, kind: "dive", zone: "lane-mid", tier: 1 },
	{
		...event,
		minute: 12,
		kind: "dive",
		zone: "lane-mid",
		tier: 1,
		initiator: "red",
	},
	{ ...event, minute: 11, kind: "invade", zone: "jungle-red-top" },
	{ ...event, minute: 10, kind: "roam", zone: "lane-bot", roamer: "mid" },
	{ ...event, minute: 9, kind: "gank", zone: "lane-top" },
];

test.each([
	[
		"es-ES",
		["Cazada", "Asedio", "Dive", "Dive frustrado", "Invasión", "Roam", "Gank"],
	],
	[
		"en-US",
		["Pick-off", "Siege", "Dive", "Dive denied", "Invade", "Roam", "Gank"],
	],
])("in %s each new play's row has its icon", async (locale, names) => {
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
	const headings = screen.getAllByRole("heading", { level: 3 });
	expect(headings.map((h) => h.textContent)).toEqual(names);
	expect(
		headings.map(
			(h) =>
				h.querySelector("[data-play-icon]")?.getAttribute("data-play-icon") ??
				null,
		),
	).toEqual(["kill", "siege", "dive", "diveDenied", "invade", "roam", null]);
	for (const h of headings)
		for (const icon of h.querySelectorAll("[data-play-icon]"))
			expect(icon.getAttribute("aria-hidden")).toBe("true");
});
