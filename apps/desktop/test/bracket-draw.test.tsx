import type { BracketView } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { BracketDraw } from "../src/renderer/competition/bracket/bracket-draw";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Draw = NonNullable<BracketView["draw"]>;
const draw = (relaxed: Draw["relaxed"] = []): Draw => ({
	tiers: [
		{ team: "a", tier: 1 },
		{ team: "b", tier: 1 },
		{ team: "c", tier: 2 },
		{ team: "d", tier: 3 },
		{ team: "e", tier: 4 },
		{ team: "f", tier: 4 },
	],
	pairs: [
		["c", "d"],
		["a", "e"],
		["b", "f"],
	],
	relaxed,
});

test.each(["en-US", "es-ES"])(
	"a draw that broke no rule shows no line in %s",
	async (locale) => {
		const { container } = await renderInLocale(
			<BracketDraw draw={draw()} />,
			locale,
		);
		expect(screen.queryByRole("paragraph")).toBeNull();
		expect(container.textContent).not.toMatch(/Tiered draw|Sorteo por niveles/);
	},
);

test.each([
	[
		"en-US",
		[
			"Same region in one half of the bracket: no other draw was possible",
			"Rematch: no other pairing was possible",
		],
	],
	[
		"es-ES",
		[
			"Misma región en una mitad del cuadro: no había otro sorteo posible",
			"Revancha: no había otro cruce posible",
		],
	],
])(
	"%s explains each relaxed rule in words, in order, and nothing else",
	async (locale, notes) => {
		await renderInLocale(
			<BracketDraw draw={draw(["regionHalf", "rematch"])} />,
			locale,
		);
		expect(
			screen.getAllByRole("paragraph").map((note) => note.textContent),
		).toEqual(notes);
	},
);

test.each([
	[
		"en-US",
		"Two teams from the same league in one group: no other place was possible",
	],
	[
		"es-ES",
		"Dos equipos de la misma liga en un grupo: no había otro hueco posible",
	],
])(
	"%s explains a group draw that had to put two teams of a league together (#648)",
	async (locale, note) => {
		await renderInLocale(
			<BracketDraw draw={{ ...draw(["league"]), kind: "pots" }} />,
			locale,
		);
		expect(screen.getAllByRole("paragraph").map((p) => p.textContent)).toEqual([
			note,
		]);
	},
);
