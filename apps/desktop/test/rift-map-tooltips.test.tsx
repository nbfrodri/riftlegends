import type { MapSnapshot, MatchView } from "@rift-legends/contracts";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { type PlayMark, playsAt } from "../src/renderer/match/play-marks";
import { RiftMap } from "../src/renderer/match/rift-map";
import { teamMap } from "../src/renderer/match/team-map";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Played = Extract<MatchView["facts"][number], { type: "match.event" }>;

// #2142: the tooltip of every mark on the match map says what its picture
// does not, and a play's mark stays while the pointer or the focus is on it.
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

const players = new Map(
	[
		["faker", "Faker", "blue"],
		["oner", "Oner", "blue"],
		["chovy", "Chovy", "red"],
		["canyon", "Canyon", "red"],
	].map(([id = "", handle = "", team]) => [
		id,
		{ handle, champion: "Ahri", championName: "Ahri", side: team },
	]),
);

const event = (fields: Partial<Played>): Played => ({
	type: "match.event",
	game: 1,
	minute: 15,
	second: 0,
	kind: "kill",
	side: "blue",
	zone: "lane-top",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...fields,
});
const death = (killer: string, victim: string) => ({
	killer,
	victim,
	assists: [],
});
const pick = event({ kills: [death("faker", "chovy")] });

const marks = (facts: Played[], second: number): PlayMark[] =>
	playsAt(facts, second, {
		sideOf: (id) => (players.get(id)?.side === "blue" ? "blue" : "red"),
		seconds: 30,
	});

const mapAt = (
	facts: Played[],
	second: number,
	red: MapSnapshot["red"] = intact,
	minute?: number,
) => (
	<RiftMap
		names={{ blue: "T1", red: "Gen.G" }}
		ids={{ blue: "t1", red: "geng" }}
		views={{ blue: teamMap(intact, second), red: teamMap(red, second) }}
		second={second}
		minute={minute}
		plays={marks(facts, second)}
		players={players}
		facts={facts}
	/>
);

const tip = (el: Element | null) => ({
	heading: el?.getAttribute("data-tooltip-heading"),
	content: el?.getAttribute("data-tooltip"),
});

describe("the text of a play's mark", () => {
	test.each([
		[
			"who died and by whom",
			pick,
			"Cazada para T1, 14:00",
			"Faker elimina a Chovy",
		],
		[
			"the first one the loser lost, and how many more died",
			event({
				kind: "dive",
				initiator: "blue",
				tier: 1,
				kills: [
					death("canyon", "oner"),
					death("faker", "chovy"),
					death("faker", "canyon"),
				],
			}),
			"Dive para T1, 14:00",
			"Faker elimina a Chovy y 2 bajas más",
		],
		[
			"the plates a lane lost before the sieges (#2028)",
			event({ kind: "siege", tier: 1, plates: { blue: 2, red: 0 } }),
			"Placas para T1, 14:00",
			"Tomó 2 placas",
		],
		[
			"nothing more when nobody died",
			event({ kind: "roam" }),
			"Roam para T1, 14:00",
			"",
		],
	])("%s", async (_, fact, heading, content) => {
		await renderInLocale(mapAt([fact], 840), "es-ES");
		const mark = screen
			.getByRole("group", { name: "Jugadas recientes" })
			.querySelector("[role=img]");
		expect(tip(mark ?? null)).toEqual({ heading, content });
		// The same words for the screen reader.
		expect(mark?.getAttribute("aria-label")).toBe(
			[heading, content].filter(Boolean).join(". "),
		);
	});
});

/** The map with a clock the test moves. */
function Replay({ facts, start }: { facts: Played[]; start: number }) {
	const [second, setSecond] = useState(start);
	return (
		<>
			<input
				aria-label="second"
				value={second}
				onChange={(e) => setSecond(Number(e.target.value))}
			/>
			{mapAt(facts, second)}
		</>
	);
}
const moveTo = (second: number) =>
	fireEvent.change(screen.getByLabelText("second"), {
		target: { value: String(second) },
	});

describe("a mark under the pointer or the focus", () => {
	const find = (name = /^Pick-off for T1, 14:00/) =>
		screen.queryByRole("img", { name });
	const mark = () => {
		const found = find();
		if (!found) throw new Error("no mark");
		return found;
	};
	const opacity = () =>
		mark().closest<HTMLElement>("[data-play]")?.style.opacity;
	const replay = (facts = [pick], start = 840) =>
		renderInLocale(<Replay facts={facts} start={start} />, "en-US", {
			tooltipDelay: 0,
		});

	test("stays, whole and with its tooltip, until the pointer leaves", async () => {
		await replay();
		const node = mark();
		fireEvent.pointerEnter(node);
		await waitFor(() =>
			expect(screen.getByRole("tooltip").textContent).toContain(
				"Faker kills Chovy",
			),
		);
		moveTo(865);
		expect(opacity()).toBe("1");
		moveTo(2000);
		// The same element: a new one would lose the pointer and the tooltip.
		expect(mark()).toBe(node);
		expect(opacity()).toBe("1");
		expect(screen.getByRole("tooltip").textContent).toContain(
			"Faker kills Chovy",
		);
		fireEvent.pointerLeave(node);
		expect(find()).toBeNull();
	});

	test("fades again as its second says once the pointer leaves in time", async () => {
		await replay();
		fireEvent.pointerEnter(mark());
		moveTo(865);
		fireEvent.pointerLeave(mark());
		expect(opacity()).toBe("0.5");
	});

	test("can be reached with the keyboard and stays while it has the focus", async () => {
		await replay();
		fireEvent.keyDown(document.body, { key: "Tab" });
		act(() => mark().focus());
		expect(document.activeElement).toBe(mark());
		moveTo(2000);
		expect(opacity()).toBe("1");
		act(() => mark().blur());
		expect(find()).toBeNull();
	});

	test("a newer play at its spot waits for it", async () => {
		const later = event({ second: 20, kills: [death("oner", "canyon")] });
		await replay([pick, later]);
		fireEvent.pointerEnter(mark());
		moveTo(870);
		expect(mark()).toBeTruthy();
		expect(find(/^Pick-off for T1, 14:20/)).toBeNull();
		fireEvent.pointerLeave(mark());
		expect(find()).toBeNull();
		expect(find(/^Pick-off for T1, 14:20/)).toBeTruthy();
	});

	test("keeps its element when a play is marked elsewhere", async () => {
		const later = event({ second: 20, zone: "lane-bot" });
		await replay([pick, later]);
		const node = mark();
		fireEvent.pointerEnter(node);
		moveTo(875);
		expect(mark()).toBe(node);
		expect(find(/^Pick-off for T1, 14:20/)).toBeTruthy();
	});
});

describe("the other marks of the map", () => {
	const fallen = {
		...intact,
		towers: { top: 1, mid: 0, bot: 0 },
		inhibitors: { top: null, mid: 1200, bot: null },
		nexusTowers: 1,
		nexusRespawns: [1300],
	} satisfies MapSnapshot["red"];
	const facts = [
		event({ kind: "tower", tier: 1, minute: 11 }),
		event({ kind: "tower", tier: 1, minute: 12, side: "red" }),
		event({ kind: "inhibitor", zone: "lane-mid", minute: 14 }),
		event({ kind: "tower", tier: 4, zone: "base-red", minute: 10 }),
		event({ kind: "tower", tier: 4, zone: "base-red", minute: 15 }),
		// Not yet: the clock is before it.
		event({ kind: "inhibitor", zone: "lane-mid", minute: 30 }),
	];
	const labels = (pattern: RegExp) =>
		screen
			.queryAllByRole("img", { name: pattern })
			.map((el) => [el.getAttribute("aria-label"), tip(el).content]);

	test("a fallen structure says who took it and when", async () => {
		await renderInLocale(mapAt(facts, 1000, fallen), "es-ES");
		expect(labels(/destruid/)).toEqual(
			[
				"Torre destruida por T1, 10:00",
				"Inhibidor destruido por T1, 13:00",
				"Torre destruida por T1, 14:00",
			].map((text) => [text, text]),
		);
	});

	test("a nexus tower keeps its minute when the other falls before the map shows it", async () => {
		const falls = [
			event({ kind: "tower", tier: 4, minute: 31, second: 50 }),
			event({ kind: "tower", tier: 4, minute: 32, second: 5 }),
		];
		// The map still shows the end of minute 31, with one tower down.
		await renderInLocale(
			mapAt(falls, 1870, { ...intact, nexusTowers: 1, nexusRespawns: [] }, 31),
			"es-ES",
		);
		expect(labels(/destruid/)[0]?.[0]).toBe("Torre destruida por T1, 30:50");
	});

	test("without its event, only that it fell", async () => {
		await renderInLocale(mapAt([], 1000, fallen), "es-ES");
		expect(labels(/^Torre destruida$/)).toHaveLength(2);
	});

	const pit = (name: string) =>
		tip(screen.getByRole("img", { name: new RegExp(`^${name}`) }));

	test("a pit says what fell there last", async () => {
		const taken = [
			event({ kind: "dragon", zone: "dragon-pit", drake: "ocean", minute: 6 }),
			event({
				kind: "dragon",
				zone: "dragon-pit",
				drake: "infernal",
				side: "red",
				minute: 12,
			}),
			event({ kind: "baron", zone: "baron-pit", minute: 26 }),
		];
		await renderInLocale(mapAt(taken, 800), "es-ES");
		expect(pit("Dragón")).toEqual({
			heading: "Dragón",
			content: "Último: Dragón infernal para Gen.G, 11:00",
		});
		expect(pit("Barón")).toEqual({
			heading: "Barón",
			content: "Todavía no ha caído nada aquí",
		});
	});
});
