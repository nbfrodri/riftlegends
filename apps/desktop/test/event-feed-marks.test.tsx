import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// #1831: the marks of no points of #1573 say what weighed on who died, not on
// who won, so they have a line of their own and stay out of the shares.
const play = (
	kind: "gank" | "dive" | "fight" | "kill" | "baron" | "tower" | "nexus",
	marks: readonly string[],
) => ({
	type: "match.event",
	game: 1,
	minute: 9,
	second: 12,
	kind,
	side: "blue",
	...(kind === "dive" && { initiator: "blue", tier: 1 }),
	...(kind === "tower" && { tier: 3 }),
	zone: "lane-bot",
	kills: [{ killer: "faker", victim: "ruler", assists: [] }],
	gold: { blue: 300, red: 0 },
	chance: 6000,
	causes: [
		{ key: "numbers", points: 30_000 },
		{ key: "gold", points: -10_000 },
		...marks.map((key) => ({ key, points: 0 })),
	],
});
const feed = (fact: object, locale: string) =>
	renderInLocale(
		<EventFeed
			facts={[fact] as never}
			second={20 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		locale,
	);
/** The shares of the causes, as a screen reader hears them. */
const shares = () =>
	screen
		.getAllByRole("img")
		.flatMap((tag) => tag.getAttribute("aria-description") ?? []);

describe("the marks of who died in the event feed (#1831)", () => {
	test.each([
		[
			"es-ES",
			"gank",
			"mobility",
			"Influyó en quién murió: la poca movilidad de la víctima.",
		],
		[
			"es-ES",
			"dive",
			"mobility",
			"Influyó en quién murió: la poca movilidad de la víctima.",
		],
		[
			"es-ES",
			"fight",
			"melee",
			"Influyó en quién murió: el support melee del rival.",
		],
		[
			"en-US",
			"gank",
			"mobility",
			"Weighed on who died: the victim's low mobility.",
		],
		[
			"en-US",
			"dive",
			"mobility",
			"Weighed on who died: the victim's low mobility.",
		],
		[
			"en-US",
			"fight",
			"melee",
			"Weighed on who died: the rival's melee support.",
		],
	] as const)(
		"in %s a %s marked %s explains it and keeps its percentages",
		async (locale, kind, mark, text) => {
			await feed(play(kind, []), locale);
			expect(screen.queryByText(text)).toBeNull();
			const unmarked = shares();
			expect(unmarked.join()).toMatch(/75\s?%.*25\s?%/);
			cleanup();

			await feed(play(kind, [mark]), locale);
			expect(screen.getByText(text)).toBeTruthy();
			expect(shares()).toEqual(unmarked);
		},
	);

	test("another cause of no points stays out", async () => {
		await feed(play("gank", ["dragons"]), "es-ES");
		expect(screen.queryByText(/Influyó/)).toBeNull();
	});
});

function expectExplanation(text: string) {
	const labels = document.querySelectorAll<HTMLElement>("[data-tooltip]");
	const label = [...labels].find((node) => node.dataset.tooltip === text);
	expect(label?.getAttribute("aria-description")).toBe(text);
	expect(label?.tabIndex).toBe(0);
	expect(label?.textContent).toBeTruthy();
	expect(screen.queryByText(text)).toBeNull();
}

// #1926: a team with two or more players up over its rival goes after the ones
// left, a mark of no points too: it moved whether there was a hunt.
describe("the chase of the players left (#1926)", () => {
	test.each([
		["es-ES", "Fueron a por los que quedaban: iban con más vivos."],
		["en-US", "They went after the ones left: they had more players alive."],
	] as const)(
		"in %s a hunt off it explains it and keeps its percentages",
		async (locale, text) => {
			await feed(play("kill", []), locale);
			expect(screen.queryByText(text)).toBeNull();
			const unmarked = shares();
			cleanup();

			await feed(play("kill", ["chase"]), locale);
			expectExplanation(text);
			expect(shares()).toEqual(unmarked);
		},
	);
});

// #1983: a chase that got one can go on and get the next, told on its own line.
describe("the chase that went on (#1983)", () => {
	test.each([
		["es-ES", "La persecución siguió y cayó más de uno."],
		["en-US", "The chase went on and more than one fell."],
	] as const)(
		"in %s it is told on its own line and keeps the percentages",
		async (locale, text) => {
			await feed(play("kill", ["chase"]), locale);
			expect(screen.queryByText(text)).toBeNull();
			const once = shares();
			cleanup();

			await feed(play("kill", ["chase", "chaseAgain"]), locale);
			expectExplanation(text);
			expect(shares()).toEqual(once);
		},
	);
});

// #1982, #2069, #2073: why a side went for the baron, in one short line.
describe("why they went for the baron (#2073)", () => {
	const ALIVE_ES = "Más vivos: acababan de cazar a un rival.";
	const GOLD_ES =
		"Más oro: quien va por delante va más a menudo al barón tras una cazada.";
	const JUNGLER_ES =
		"Sin jungla rival: con él muerto se va más a menudo al barón.";
	const FIGHT_ES =
		"Más oro: quien va por delante va más a menudo al primer barón tras ganar una pelea.";
	test.each([
		["es-ES", ["afterPick"], "Fueron tras una cazada: más vivos.", [ALIVE_ES]],
		[
			"es-ES",
			["afterPick", "pickGold"],
			"Fueron tras una cazada: más vivos y más oro.",
			[ALIVE_ES, GOLD_ES],
		],
		[
			"es-ES",
			["afterPick", "pickGold", "junglerDown"],
			"Fueron tras una cazada: más vivos, más oro y sin jungla rival.",
			[ALIVE_ES, GOLD_ES, JUNGLER_ES],
		],
		[
			"en-US",
			["afterPick", "pickGold", "junglerDown"],
			"They went after a pick: more alive, more gold, and no rival jungler.",
			[
				"More alive: they had just picked off a rival.",
				"More gold: the side ahead goes for the baron after a pick more often.",
				"No rival jungler: with him dead a side goes for the baron more often.",
			],
		],
		[
			"es-ES",
			["fightGold"],
			"Fueron tras ganar una pelea: más oro.",
			[FIGHT_ES],
		],
		[
			"en-US",
			["fightGold"],
			"They went after winning a fight: more gold.",
			[
				"More gold: the side ahead goes for the first baron after a won fight more often.",
			],
		],
	] as const)(
		"in %s, with %j, only the reasons that apply, each explained in the tooltip",
		async (locale, marks, line, reasons) => {
			await feed(play("baron", marks), locale);
			const told = screen.getByRole("img", { name: line });
			expect(told.textContent).toBe(line);
			expect(told.getAttribute("aria-description")).toBe(reasons.join(" "));
			// The explanations are only in the tooltip, which the keyboard opens.
			for (const reason of reasons)
				expect(screen.queryByText(reason)).toBeNull();
			act(() => told.focus());
			const tooltip = await screen.findByRole("tooltip");
			expect(
				within(tooltip)
					.getAllByRole("listitem")
					.map((item) => item.textContent),
			).toEqual(reasons);
		},
	);

	test("a baron they went for without any of them says nothing, and the shares of the causes stay", async () => {
		await feed(play("baron", []), "es-ES");
		expect(screen.queryByText(/^Fueron tras/)).toBeNull();
		const unmarked = shares();
		cleanup();
		await feed(play("baron", ["afterPick", "pickGold"]), "es-ES");
		expect(shares().filter((text) => text.includes("%"))).toEqual(unmarked);
	});
});

// #2073: the defenders who fall to the winner who ends the game.
describe("the defenders killed on the way to the nexus (#2073)", () => {
	test.each([
		["es-ES", 1, "Cayó defendiendo el nexo", "Cazada"],
		["es-ES", 2, "Cayeron defendiendo el nexo", "Cazada"],
		["en-US", 1, "Fell defending the nexus", "Pick-off"],
		["en-US", 2, "Fell defending the nexus", "Pick-off"],
	] as const)(
		"in %s, with %i dead, its title says so once, and not that they were hunted",
		async (locale, dead, title, hunt) => {
			const kill = { killer: "a", victim: "b", assists: [] };
			const died = Array.from({ length: dead }, () => kill);
			const named = async (marks: Parameters<typeof play>[1]) => {
				await feed({ ...play("kill", marks), kills: died }, locale);
				const [heading] = screen.getAllByRole("heading", { level: 3 });
				return heading?.textContent;
			};
			expect(await named([])).toBe(hunt);
			cleanup();
			expect(await named(["nexusDefence"])).toBe(title);
			expect(screen.queryByText(hunt)).toBeNull();
			expect(screen.getAllByText(/(defendiendo|defending)/)).toHaveLength(1);
		},
	);
});

// #1951: why a base falls with its defenders up.
describe("the siege of a base with its defenders up (#1951)", () => {
	test.each([
		[
			"es-ES",
			"baronSiege",
			"Asediaron con el barón: antes volvieron a su base.",
		],
		[
			"en-US",
			"baronSiege",
			"They sieged with the baron, after going back to their base.",
		],
		["es-ES", "openLanes", "Entraron en la base por las calles abiertas."],
		["en-US", "openLanes", "They got into the base through the open lanes."],
	] as const)(
		"in %s a turret marked %s says so",
		async (locale, mark, text) => {
			await feed(play("tower", []), locale);
			expect(screen.queryByText(text)).toBeNull();
			cleanup();

			await feed(play("tower", [mark]), locale);
			expectExplanation(text);
		},
	);
});

// #1951: how a siege of the nexus went with its defenders up.
describe("the siege of the nexus (#1951)", () => {
	test.each([
		[
			"es-ES",
			"tower",
			"nexusSiege",
			"Asediaron el nexo con los defensores vivos.",
		],
		[
			"en-US",
			"tower",
			"nexusSiege",
			"They sieged the nexus with its defenders alive.",
		],
		[
			"es-ES",
			"fight",
			"baseFight",
			"Los defensores salieron a parar el asedio de su nexo.",
		],
		[
			"en-US",
			"fight",
			"baseFight",
			"The defenders came out to stop the siege of their nexus.",
		],
		[
			"es-ES",
			"nexus",
			"siegeThrough",
			"Nadie pudo parar el asedio y siguieron hasta el nexo.",
		],
		[
			"en-US",
			"nexus",
			"siegeThrough",
			"Nobody could stop the siege and they went on to the nexus.",
		],
	] as const)(
		"in %s a %s marked %s says so",
		async (locale, kind, mark, text) => {
			await feed(play(kind, []), locale);
			expect(screen.queryByText(text)).toBeNull();
			cleanup();

			await feed(play(kind, [mark]), locale);
			expectExplanation(text);
		},
	);
});
