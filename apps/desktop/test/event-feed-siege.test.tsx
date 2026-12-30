import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, E3 (#1397): a siege row says how many plates it took.
const siege = {
	type: "match.event",
	game: 1,
	minute: 17,
	second: 12,
	kind: "siege",
	side: "red",
	zone: "lane-bot",
	tier: 1,
	kills: [],
	plates: { blue: 0, red: 2 },
	gold: { blue: 0, red: 240 },
	chance: 5800,
	causes: [{ key: "waves", points: 40_000 }],
};

test.each([
	["es-ES", "Asedio", "Tomó 2 placas"],
	["en-US", "Siege", "Took 2 plates"],
])(
	"in %s a siege row shows the plates it took",
	async (locale, heading, plates) => {
		await renderInLocale(
			<EventFeed
				facts={[siege] as never}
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
		const note = screen.getByText(plates).parentElement;
		expect(note?.dataset.tooltip).toBe(plates);
		expect(note?.querySelector('[aria-hidden="true"]')?.textContent).toContain(
			"2",
		);
		expect(note?.querySelector('[aria-label="Gen.G"]')).toBeTruthy();
		expect(note?.querySelector('[data-play-icon="plates"]')).toBeTruthy();
	},
);
