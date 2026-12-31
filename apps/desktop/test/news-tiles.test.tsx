import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { careersCore } from "./careers-core";
import { isInSuit, newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";

// What a small picture of the news draws (plan 22; #2255). It is hidden from a
// reader, who has what it leaves out in the text of its tile.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const careers = careersCore();

/** The first tile next to the lead. */
async function tileOf(change: object) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	const items = [newsItem({ importance: 3 }), newsItem(change)];
	withNews(apis, [{ year: 2026, monday: -3, weeks: [items] }]);
	const { user, sidebar } = await openCareer({ ...careers, apis: () => apis });
	await user.click(sidebar.getByRole("button", { name: "Noticias" }));
	const list = await screen.findByRole("list", { name: "Más noticias" });
	const tile = within(list).getByRole("button");
	const drawn = within(tile)
		.queryAllByRole("img", { hidden: true })
		.flatMap((image) => image.getAttribute("aria-label") ?? []);
	return { tile: within(tile), drawn };
}

describe("a tile", () => {
	const clubs = (...told: [string, boolean][]) => ({
		kind: "clubs",
		clubs: told.map(([club, isOut]) => ({ club, isOut })),
	});
	const playoffs = {
		...{ class: "playoffs", template: "playoffsOut" },
		values: { competition: "LCK", clubs: ["breakwater"], count: 2 },
	};

	test("says who is still in, which it only draws lighter", async () => {
		const { tile } = await tileOf({
			...playoffs,
			figure: clubs(["forge", false], ["shoal", false], ["breakwater", true]),
		});
		expect(tile.getByText("Siguen Forge y Shoal")).toBeTruthy();
	});

	test.each([
		["is out", true],
		["is still in", false],
	])("says nothing of it when everyone %s", async (_, isOut) => {
		const { tile, drawn } = await tileOf({
			...playoffs,
			figure: clubs(["forge", isOut], ["shoal", isOut]),
		});
		expect(tile.queryByText(/^Siguen? /)).toBeNull();
		expect(drawn).toEqual(["Forge", "Shoal"]);
	});

	test("draws a manager in a suit, never as a player", async () => {
		const { drawn, tile } = await tileOf({
			class: "manager",
			template: "managerSacked",
			values: { club: "shoal", manager: { id: "manager-1", nick: "Vexel" } },
			people: [{ kind: "manager", id: "manager-1" }],
			clubs: ["shoal"],
		});
		expect(drawn).toEqual(["Shoal", "Retrato de Vexel"]);
		const boss = tile.getByRole("img", { hidden: true, name: /Vexel/ });
		expect(isInSuit(boss)).toBe(true);
	});

	test("names a manager without a name as their club", async () => {
		const { drawn } = await tileOf({
			...{ class: "manager", template: "youSacked" },
			...{ values: { club: "forge" }, clubs: ["forge"] },
		});
		expect(drawn).toEqual(["Forge", "Retrato de Forge"]);
	});

	test("has the crest of a club when nobody knows who played", async () => {
		const { drawn } = await tileOf({ clubs: ["forge"] });
		expect(drawn).toEqual(["Forge"]);
	});
});
