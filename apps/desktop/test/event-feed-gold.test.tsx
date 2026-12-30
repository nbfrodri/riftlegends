import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 35 (#893): the row of an objective says who takes the killer's gold and
// what each player gets, and the first tower of the game says its bounty.
const event = (kind: string, more: object) => ({
	type: "match.event",
	game: 1,
	minute: 27,
	second: 12,
	kind,
	side: "red",
	zone: "baron-pit",
	kills: [],
	gold: { blue: 0, red: 850 },
	chance: 5800,
	causes: [],
	...more,
});
const baron = event("baron", {
	finishers: { red: { role: "jungle", gold: 100 } },
});
const dragon = event("dragon", {
	zone: "dragon-pit",
	gold: { blue: 0, red: 75 },
	finishers: { red: { role: "bot", gold: 75 } },
});
const grubs = event("grub", {
	gold: { blue: 30, red: 60 },
	grubs: { blue: 1, red: 2 },
	finishers: {
		blue: { role: "jungle", gold: 30 },
		red: { role: "jungle", gold: 60 },
	},
});
const tower = event("tower", { zone: "lane-top", tier: 1, firstTower: 300 });
const old = event("baron", {});

const show = (fact: object, locale: string) =>
	renderInLocale(
		<EventFeed
			facts={[fact] as never}
			second={40 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={
				new Map([
					[
						"canyon",
						{
							handle: "Canyon",
							role: "jungle",
							side: "red",
							champion: "viego",
						},
					],
				]) as never
			}
			ended
		/>,
		locale,
	);

test.each([
	["es-ES", baron, ["100 Canyon, 150 cada uno"]],
	["en-US", baron, ["100 Canyon, 150 each"]],
	// Without a known player, the role.
	["es-ES", dragon, ["75 de oro para ADC."]],
	["en-US", dragon, ["75 gold for ADC."]],
	["es-ES", grubs, ["60 de oro para Canyon.", "30 de oro para Jungla."]],
	["es-ES", tower, ["Primera torre: 300 de oro más."]],
	["en-US", tower, ["First tower: 300 more gold."]],
])(
	"in %s the row tells the gold of the objective",
	async (locale, fact, lines) => {
		await show(fact, locale);
		expect(
			[...document.querySelectorAll("[data-gold]")].map((p) => p.textContent),
		).toEqual(lines);
	},
);

test("shared gold explains both amounts on focus", async () => {
	await show(baron, "es-ES");
	const label = screen.getByText("100 Canyon, 150 cada uno");
	const detail = "100 de oro para Canyon y 150 para cada jugador del equipo.";
	expect(label.dataset.tooltip).toBe(detail);
	expect(label.getAttribute("aria-description")).toBe(detail);
	expect(label.tabIndex).toBe(0);
});

test("a log saved before says nothing about it", async () => {
	await show(old, "es-ES");
	expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
	expect(document.querySelector("[data-gold]")).toBeNull();
});
