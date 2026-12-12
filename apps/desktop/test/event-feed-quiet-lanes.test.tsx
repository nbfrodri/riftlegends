import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, decision 3 (#1395): a lane with nothing to tell (no kill, plates
// or Flash) goes into one row per span; the facts do not change.
const lane = (
	minute: number,
	zone: string,
	extra: Record<string, unknown> = {},
) => ({
	type: "match.event",
	game: 1,
	minute,
	second: 10,
	kind: "lane",
	side: "blue",
	zone,
	kills: [],
	gold: { blue: 100, red: 0 },
	chance: 5000,
	causes: [],
	...extra,
});

const facts = [
	lane(2, "lane-top"),
	lane(3, "lane-mid"),
	lane(4, "lane-bot", { plates: { blue: 1, red: 0 } }),
	lane(5, "lane-top"),
	lane(6, "lane-mid", {
		spent: {
			blue: [],
			red: [{ role: "mid", resource: "flash", readyAt: 600 }],
		},
	}),
];

test.each([
	[
		"es-ES",
		[
			"Presión de línea",
			"Líneas igualadas",
			"Presión de línea",
			"Líneas igualadas",
		],
		"Tomó 1 placa",
	],
	[
		"en-US",
		["Lane pressure", "Even lanes", "Lane pressure", "Even lanes"],
		"Took 1 plate",
	],
])(
	"in %s quiet lanes share one row per span and the others keep theirs",
	async (locale, headings, plates) => {
		await renderInLocale(
			<EventFeed
				facts={facts as never}
				second={10 * 60}
				names={{ blue: "T1", red: "Gen.G" }}
				ids={{ blue: "T1", red: "Gen.G" }}
				players={new Map()}
				ended
			/>,
			locale,
		);
		expect(
			screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
		).toEqual(headings);
		expect(screen.getByText(plates)).toBeTruthy();
	},
);

test("a span's row lists only the quiet lanes played so far", async () => {
	await renderInLocale(
		<EventFeed
			facts={facts as never}
			second={100}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		"en-US",
	);
	expect(
		screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
	).toEqual(["Even lanes"]);
	expect(screen.getByText("Top")).toBeTruthy();
	expect(screen.queryByText("Mid")).toBeNull();
});
