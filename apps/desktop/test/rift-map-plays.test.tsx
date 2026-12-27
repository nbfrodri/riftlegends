import type { MapSnapshot } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { PlayMark } from "../src/renderer/match/play-marks";
import { mapPoint, STRUCTURES } from "../src/renderer/match/rift-layout";
import { RiftMap } from "../src/renderer/match/rift-map";
import { teamMap } from "../src/renderer/match/team-map";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 45, V22 (#1401): each new play has its own mark on the minimap, named
// for the screen reader in both languages.
const intact = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];

const tower = STRUCTURES.blue.lanes.bot.towers[0];
const plays: PlayMark[] = [
	{
		kind: "kill",
		side: "blue",
		at: 840,
		until: 870,
		world: [1700, 13200],
		plates: 0,
		offset: [1.66, 1.66],
	},
	{
		kind: "siege",
		side: "red",
		at: 972,
		until: 1002,
		world: tower,
		plates: 2,
		offset: [1.66, 1.66],
	},
	{
		kind: "dive",
		side: "red",
		at: 552,
		until: 582,
		world: [5048, 4812],
		plates: 0,
		offset: [1.66, 1.66],
	},
	{
		kind: "diveDenied",
		side: "blue",
		at: 600,
		until: 630,
		world: [981, 10441],
		plates: 0,
		offset: [1.66, 1.66],
	},
	{
		kind: "invade",
		side: "blue",
		at: 140,
		until: 170,
		world: [10900, 6900],
		plates: 0,
		offset: [1.66, 1.66],
	},
	{
		kind: "roam",
		side: "blue",
		at: 454,
		until: 484,
		world: [13200, 1700],
		plates: 0,
		offset: [1.66, 1.66],
	},
	{
		kind: "nexusDefence",
		side: "blue",
		at: 990,
		until: 1020,
		world: [12500, 12500],
		plates: 0,
		offset: [1.66, 1.66],
	},
];

const renderPlays = (locale: string) =>
	renderInLocale(
		<RiftMap
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "t1", red: "geng" }}
			views={{ blue: teamMap(intact, 0), red: teamMap(intact, 0) }}
			second={1000}
			plays={plays}
		/>,
		locale,
	);

test.each([
	[
		"es-ES",
		[
			"Cazada para T1, 14:00",
			"Asedio para Gen.G, 16:12. Tomó 2 placas",
			"Dive para Gen.G, 09:12",
			"Dive frustrado para T1, 10:00",
			"Invasión para T1, 02:20",
			"Roam para T1, 07:34",
			"Cayó defendiendo el nexo, 16:30",
		],
	],
	[
		"en-US",
		[
			"Pick-off for T1, 14:00",
			"Siege for Gen.G, 16:12. Took 2 plates",
			"Dive for Gen.G, 09:12",
			"Dive denied for T1, 10:00",
			"Invade for T1, 02:20",
			"Roam for T1, 07:34",
			"Fell defending the nexus, 16:30",
		],
	],
])("in %s each play is named on the map", async (locale, labels) => {
	await renderPlays(locale);
	const group = screen.getByRole("group", {
		name: locale === "es-ES" ? "Jugadas recientes" : "Recent plays",
	});
	const marks = [...group.querySelectorAll<HTMLElement>("[role=img]")];
	expect(marks.map((m) => m.getAttribute("aria-label")).sort()).toEqual(
		[...labels].sort(),
	);
});

test("each mark sits at its play's spot, in its side's colour, with its own icon", async () => {
	await renderPlays("en-US");
	const siege = screen.getByRole("img", { name: /^Siege for Gen\.G/ });
	expect(siege.closest("[data-side]")?.getAttribute("data-side")).toBe("red");
	expect(siege.querySelector("[data-play-icon=siege]")).toBeTruthy();
	const { left, top } = mapPoint(tower);
	const spot = siege.closest<HTMLElement>("[data-at]");
	expect(spot?.style.left).toBe(`${left}%`);
	expect(spot?.style.top).toBe(`${top}%`);
	// The mark sits beside the spot by its offset, in em.
	const beside = siege.closest("[style*=calc]") as HTMLElement;
	expect(beside.style.left).toBe("calc(50% + 1.66em)");
	expect(beside.style.top).toBe("calc(50% + 1.66em)");
	// The count of plates shows on the mark.
	expect(siege.textContent).toBe("2");
	const denied = screen.getByRole("img", { name: /^Dive denied/ });
	expect(denied.querySelector("[data-play-icon=diveDenied]")).toBeTruthy();
});

test("without plays the map has no marks group", async () => {
	await renderInLocale(
		<RiftMap
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "t1", red: "geng" }}
			views={{ blue: teamMap(intact, 0), red: teamMap(intact, 0) }}
			second={0}
		/>,
	);
	expect(screen.queryByRole("group", { name: "Recent plays" })).toBeNull();
});

test("the icon and the plate count are dark on light, readable on both sides' fill", async () => {
	await renderPlays("en-US");
	for (const name of [/^Siege for Gen\.G/, /^Pick-off for T1/]) {
		const mark = screen.getByRole("img", { name });
		// The side's light fill with the canvas colour on it: 9.4:1 to 11.5:1.
		expect(mark.className).toMatch(/\bbg-\(--side\)/);
		expect(mark.className).toMatch(/\btext-canvas\b/);
	}
	const plates = screen
		.getByRole("img", { name: /^Siege for Gen\.G/ })
		.querySelector("[data-plates]");
	expect(plates?.textContent).toBe("2");
	expect(plates?.className).toMatch(/\bbg-text\b/);
	expect(plates?.className).toMatch(/\btext-canvas\b/);
});
