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

// #2028: the plates before 15:00 are told with the lanes, not one by one; the
// tower that falls with the last one keeps its row.
const plates = (
	minute: number,
	zone: string,
	side: "blue" | "red",
	count: number,
) =>
	lane(minute, zone, {
		kind: "siege",
		tier: 1,
		side,
		plates: { blue: 0, red: 0, [side]: count },
		gold: { blue: 0, red: 0, [side]: count * 120 },
	});
const feed = (facts: readonly unknown[], second: number, locale: string) =>
	renderInLocale(
		<EventFeed
			facts={facts as never}
			second={second}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		locale,
	);
const headings = () =>
	screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const early = [
	lane(5, "lane-top"),
	plates(5, "lane-top", "blue", 1),
	plates(6, "lane-bot", "blue", 1),
	lane(6, "lane-mid"),
	plates(7, "lane-mid", "red", 2),
	{
		...plates(7, "lane-bot", "blue", 4),
		kind: "tower",
		gold: { blue: 370, red: 0 },
	},
];

test.each([
	[
		"es-ES",
		["Torre exterior de Bot", "Líneas y placas"],
		["T1 tomó 2 placas: Top y Bot", "Gen.G tomó 2 placas: Mid"],
	],
	[
		"en-US",
		["Outer Bot tower", "Lanes and plates"],
		["T1 took 2 plates: Top and Bot", "Gen.G took 2 plates: Mid"],
	],
])(
	"in %s a span's plates share its lanes' row and the tower they fell has its own (#2028)",
	async (locale, titles, taken) => {
		await feed(early, 10 * 60, locale);
		expect(headings().sort()).toEqual([...titles].sort());
		for (const line of taken) expect(screen.getByText(line)).toBeTruthy();
	},
);

test("plates of the side that won a lane with a row of its own are told there (#2028)", async () => {
	const kill = lane(5, "lane-top", {
		plates: { blue: 1, red: 0 },
	});
	await feed(
		[
			kill,
			plates(6, "lane-top", "blue", 2),
			// The other side's go to the span's row.
			plates(7, "lane-top", "red", 1),
		],
		10 * 60,
		"en-US",
	);
	expect(headings()).toEqual(["Lanes and plates", "Lane pressure"]);
	expect(screen.getByText("Took 3 plates")).toBeTruthy();
	expect(screen.getByText("Gen.G took 1 plate: Top")).toBeTruthy();
});

test("the log tells only the plates taken so far (#2028)", async () => {
	await feed(early, 5 * 60 + 30, "en-US");
	expect(headings()).toEqual(["Lanes and plates"]);
	expect(screen.getByText("T1 took 2 plates: Top and Bot")).toBeTruthy();
	expect(screen.queryByText(/Gen\.G took/)).toBeNull();
});

test("from 15:00 a siege keeps its own row (#2028)", async () => {
	await feed(
		[plates(15, "lane-top", "blue", 1), plates(16, "lane-top", "blue", 1)],
		20 * 60,
		"en-US",
	);
	expect(headings()).toEqual(["Siege", "Lanes and plates"]);
});

test.each([
	["es-ES", 3, "Tomó 3 placas"],
	["en-US", 3, "Took 3 plates"],
	["en-US", 1, undefined],
])(
	"in %s a tower that falls early with %i of its plates says: %s (#2028)",
	async (locale, count, text) => {
		const plates = { blue: count, red: 0 };
		await renderInLocale(
			<EventFeed
				facts={
					[
						// From 15:00 a tower falls to a push, whatever plates it had.
						lane(16, "lane-top", {
							kind: "tower",
							tier: 1,
							plates: { blue: 5, red: 0 },
						}),
						lane(14, "lane-bot", { kind: "tower", tier: 1, plates }),
					] as never
				}
				second={20 * 60}
				names={{ blue: "T1", red: "Gen.G" }}
				ids={{ blue: "T1", red: "Gen.G" }}
				players={new Map()}
				ended
			/>,
			locale,
		);
		expect(
			screen.queryAllByText(/^(Tomó|Took)/).map((p) => p.textContent),
		).toEqual(text ? [text] : []);
	},
);
