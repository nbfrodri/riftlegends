import type { StageRaceView } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// The regular season on Inicio (#2232): whether the team is in the places that
// go on, and where they end in the table.

afterEach(cleanup);
const careers = careersCore();

const TOP_TWO: StageRaceView = {
	to: "playoffs",
	places: [
		{ from: 1, to: 2, reach: "in" },
		{ from: 3, to: 4, reach: "out" },
	],
	settled: false,
};

async function open(race: StageRaceView | null, locale?: string) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "competition.race", () => race);
	await openCareer({ ...careers, apis: () => apis }, locale);
	return within(
		screen.getByRole("region", {
			name: locale === "en-US" ? "Standings" : "Clasificación",
		}),
	);
}

test.each([
	[{ reach: "in", settled: false }, "Dentro por ahora"],
	[{ reach: "in", settled: true }, "Clasificado"],
	[{ reach: "out", settled: false }, "Fuera por ahora"],
	[{ reach: "out", settled: true }, "Eliminado"],
	[{ reach: "playIn", settled: false }, "En play-in por ahora"],
	[{ reach: "playIn", settled: true }, "Play-in asegurado"],
] as const)("the team is %o: «%s»", async (state, word) => {
	const card = await open({ ...TOP_TWO, ...state });
	expect(card.getByText(word)).toBeTruthy();
	expect(card.getByText("Playoffs, 2 plazas")).toBeTruthy();
});

test("the table marks where the places end, in words too", async () => {
	const card = await open({ ...TOP_TWO, reach: "in" }, "en-US");
	const cut = card
		.getAllByRole("row")
		.filter((row) => row.dataset.cut !== undefined)
		.map((row) => row.querySelector("td")?.textContent);
	expect(cut).toEqual(["2"]);
	expect(
		card.getByText("Playoffs, 2 places. Eliminated, 2 teams"),
	).toBeTruthy();
});

test("before the first series it says the places and no state", async () => {
	const card = await open(TOP_TWO);
	expect(card.getByText("Playoffs, 2 plazas")).toBeTruthy();
	expect(card.queryByText(/por ahora/)).toBeNull();
});

test("a table where every place gives the same says nothing", async () => {
	const card = await open(null);
	expect(card.getAllByRole("row").length).toBeGreaterThan(1);
	expect(card.queryByText(/plazas/)).toBeNull();
});
