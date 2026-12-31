import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { careersCore } from "./careers-core";
import { newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";

// What the big story draws of each kind of item (plan 22, #2044): its people,
// its clubs by their logo and its figure.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const careers = careersCore();

async function drawingOf(change: object) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withNews(apis, [{ year: 2026, monday: -3, weeks: [[newsItem(change)]] }]);
	const { user, sidebar } = await openCareer({ ...careers, apis: () => apis });
	await user.click(sidebar.getByRole("button", { name: "Noticias" }));
	await screen.findByRole("heading", { level: 1, name: "Noticias" });
	return within(await screen.findByTestId("news-lead"));
}

const images = (scope: Awaited<ReturnType<typeof drawingOf>>) =>
	scope
		.queryAllByRole("img")
		.map((image) => image.getAttribute("aria-label") ?? "");

/** The crests of the people drawn, who have no photo here. */
const jerseys = (scope: Awaited<ReturnType<typeof drawingOf>>) =>
	scope
		.queryAllByRole("img", { name: /^Retrato/ })
		.map((person) =>
			person.querySelector("foreignObject svg path")?.getAttribute("d"),
		);

const FORGE = "M8 12h52L49 23H20zm12 16h27L36 39H23zm4 16h9l-4 13z";

describe("the drawing of", () => {
	const sides = [
		{ club: "shoal", player: "shoal-mid", games: 2 },
		{ club: "forge", player: "forge-mid", games: 1 },
	];

	test("an upset has both players, the score and the odds it had", async () => {
		const lead = await drawingOf({
			class: "upset",
			template: "upset",
			values: { club: "shoal", rival: "forge", percent: 14 },
			figure: { kind: "series", sides, chance: 1_450 },
		});
		expect(lead.getByText("2–1")).toBeTruthy();
		expect(images(lead)).toEqual(
			expect.arrayContaining([
				"Shoal",
				"Forge",
				"El ranking le daba un 14\u00a0% de ganar",
			]),
		);
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			2,
		);
	});

	test("whoever was in a series is in the jersey they wore", async () => {
		const lead = await drawingOf({
			class: "upset",
			template: "upset",
			figure: {
				kind: "series",
				sides: [{ ...sides[0], player: "forge-top" }, sides[1]],
				chance: 1_400,
			},
		});
		const [loser, winner] = jerseys(lead);
		// Shoal's best was Forge's own top that day: not the same jersey.
		expect(winner).toBeTruthy();
		expect(winner).not.toBe(loser);
	});

	test("a title has its competition instead of the odds", async () => {
		const lead = await drawingOf({
			class: "title",
			template: "title",
			values: { club: "shoal", competition: "msi" },
			figure: {
				kind: "series",
				sides: [{ ...sides[0], player: null }, sides[1]],
				chance: 6_000,
			},
		});
		expect(images(lead)).toEqual(expect.arrayContaining(["MSI", "Shoal"]));
		expect(images(lead).join()).not.toContain("ranking");
	});

	test("a move has both clubs and until when it is signed", async () => {
		const lead = await drawingOf({
			class: "transfer",
			template: "transferFree",
			values: { club: "forge", rival: "shoal", player: "forge-top" },
			people: [{ kind: "player", id: "forge-top" }],
			figure: { kind: "move", from: "shoal", to: "forge", until: 2028 },
		});
		// From one at the left to the other at the right.
		expect(images(lead)).toEqual([
			expect.stringMatching(/^Retrato/),
			"Shoal",
			"Forge",
		]);
		expect(lead.getByText("Hasta 2028")).toBeTruthy();
	});

	test("someone who leaves a club is left without one", async () => {
		const lead = await drawingOf({
			class: "transfer",
			template: "expired",
			values: { club: "forge", player: "forge-top" },
			people: [{ kind: "player", id: "forge-top" }],
			figure: { kind: "move", from: "forge", to: null, until: null },
		});
		expect(images(lead)).toEqual(
			expect.arrayContaining(["Forge", "Agente libre"]),
		);
		expect(lead.queryByText(/^Hasta/)).toBeNull();
	});

	test("the team of the season names its five", async () => {
		const players = ["top", "jungle", "mid", "bot", "support"].map((role) => ({
			player: `forge-${role}`,
			club: "forge",
			role,
		}));
		const lead = await drawingOf({
			class: "awards",
			template: "awards",
			values: { competition: "LCK", club: "forge", player: "forge-mid" },
			figure: { kind: "lineup", players },
		});
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			5,
		);
		expect(lead.getByText("MVP")).toBeTruthy();
		// All five are of the same club, shown once.
		expect(images(lead).filter((name) => name === "Forge")).toHaveLength(1);
	});

	test("the team of the week has the rating of each, in the club of then", async () => {
		const players = ["top", "jungle", "mid", "bot", "support"].map(
			(role, index) => ({
				player: `forge-${role}`,
				club: role === "top" ? "shoal" : "forge",
				role,
				rating: 80 + index,
			}),
		);
		const lead = await drawingOf({
			class: "weekly",
			template: "weekly",
			values: { competition: "LCK", player: "forge-support", rating: 84 },
			figure: { kind: "lineup", players },
		});
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			5,
		);
		for (const rating of ["8,0", "8,1", "8,2", "8,3", "8,4"])
			expect(lead.getByText(rating)).toBeTruthy();
		expect(lead.queryByText("MVP")).toBeNull();
		expect(jerseys(lead)[0]).not.toBe(FORGE);
		expect(jerseys(lead)[1]).toBe(FORGE);
	});

	test("an MVP who is not in the five has the picture", async () => {
		const players = ["top", "jungle", "mid", "bot"].map((role) => ({
			player: `forge-${role}`,
			club: "forge",
			role,
		}));
		const lead = await drawingOf({
			class: "awards",
			template: "awards",
			values: { competition: "LCK", club: "forge", player: "shoal-support" },
			figure: { kind: "lineup", players },
		});
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			1,
		);
		expect(images(lead)).toContain("LCK");
		// Of Shoal today, but it was for Forge.
		expect(jerseys(lead)[0]).toBe(FORGE);
	});

	test("the five are of the club and position they had then", async () => {
		const lead = await drawingOf({
			class: "awards",
			template: "awards",
			values: { competition: "LCK", club: "shoal", player: "forge-top" },
			figure: {
				kind: "lineup",
				players: [
					{ player: "forge-top", club: "shoal", role: "mid" },
					{ player: "forge-mid", club: "forge", role: "top" },
				],
			},
		});
		expect(images(lead).filter((name) => !/^Retrato/.test(name))).toEqual([
			"Shoal",
			"Forge",
		]);
		expect(jerseys(lead)[1]).toBe(FORGE);
		expect(jerseys(lead)[0]).not.toBe(FORGE);
	});

	test("who left the career, or a club without a logo, still has a name", async () => {
		const gone = "Lost Star~0a1b2c3d4e5f6071";
		const lead = await drawingOf({
			class: "transfer",
			template: "expired",
			values: { club: "Old Club", player: gone },
			people: [{ kind: "player", id: gone }],
			clubs: ["Old Club"],
			figure: { kind: "move", from: "Old Club", to: null, until: null },
			link: { to: "team", team: "Old Club" },
		});
		expect(images(lead)).toEqual(
			expect.arrayContaining(["Retrato de Lost Star", "Old Club"]),
		);
		expect(lead.getByRole("heading").textContent).toMatch(/Lost Star(?!~)/);
		expect(lead.queryByRole("button")).toBeNull();
	});

	test("the first of the world have their points and places", async () => {
		const lead = await drawingOf({
			figure: {
				kind: "table",
				unit: "points",
				rows: [
					{ club: "shoal", place: 1, value: 1_642, own: false },
					{ club: "forge", place: 7, value: 1_402, own: true },
				],
			},
		});
		expect(lead.getByText("1642")).toBeTruthy();
		// The user's club stands out.
		const columnOf = (place: string) =>
			lead.getByText(place).parentElement?.classList;
		expect(columnOf("7.º")?.contains("bg-action")).toBe(true);
		expect(columnOf("1.º")?.contains("bg-action")).toBe(false);
	});

	test("the clubs that spent most have what they paid", async () => {
		const lead = await drawingOf({
			class: "balance",
			template: "balance",
			values: { club: "shoal", competition: "LCK", spent: 3_200_000 },
			figure: {
				kind: "table",
				unit: "spent",
				rows: [
					{ club: "shoal", place: 1, value: 3_200_000, own: false },
					{ club: "forge", place: 2, value: 900_000, own: true },
				],
			},
		});
		expect(lead.getByText("3,20 M$")).toBeTruthy();
		expect(lead.getByText("0,90 M$")).toBeTruthy();
		expect(images(lead)).toEqual(expect.arrayContaining(["Shoal", "Forge"]));
	});

	test("the fans of a league fill its stand", async () => {
		const lead = await drawingOf({
			class: "fans",
			template: "fansUp",
			values: { club: "forge", competition: "rift-league", place: 2 },
			figure: {
				kind: "table",
				unit: "fans",
				rows: [
					{ club: "shoal", place: 1, value: 900_000, own: false },
					{ club: "forge", place: 2, value: 700_000, own: true },
				],
			},
		});
		expect(lead.getByText("2.ª")).toBeTruthy();
		expect(images(lead)).toEqual(expect.arrayContaining(["Shoal", "Forge"]));
	});

	test("a manager in danger has the trust left", async () => {
		const lead = await drawingOf({
			class: "danger",
			template: "danger",
			values: { club: "shoal", manager: { id: "manager-1", nick: "Vexel" } },
			people: [{ kind: "manager", id: "manager-1" }],
			figure: { kind: "trust", club: "shoal", share: 1_840 },
		});
		expect(lead.getByText("18 %")).toBeTruthy();
		expect(lead.getByText("Confianza de su directiva")).toBeTruthy();
	});

	test("the extra places have each league and the club that won them", async () => {
		const lead = await drawingOf({
			class: "places",
			template: "places",
			values: { competition: "worlds", leagues: ["LCK", "LPL"] },
			figure: {
				kind: "places",
				leagues: [
					{ league: "LCK", club: "forge" },
					{ league: "LPL", club: null },
				],
			},
		});
		expect(images(lead)).toEqual(
			expect.arrayContaining(["Worlds", "LCK", "LPL", "Forge"]),
		);
	});

	test("each club that goes to an event is next to its league", async () => {
		const lead = await drawingOf({
			class: "qualified",
			template: "qualified",
			values: { competition: "worlds", leagues: ["LCK"], clubs: ["forge"] },
			figure: {
				kind: "places",
				leagues: ["forge", "shoal", "breakwater"].map((club) => ({
					league: "LCK",
					club,
				})),
			},
		});
		expect(images(lead).filter((name) => name === "LCK")).toHaveLength(3);
		expect(images(lead)).toEqual(
			expect.arrayContaining(["Worlds", "Forge", "Shoal", "Breakwater"]),
		);
	});

	test("the clubs of some knockouts are there, dim those that are out", async () => {
		const lead = await drawingOf({
			class: "playoffs",
			template: "playoffsOut",
			values: { competition: "LCK", clubs: ["shoal"], count: 2 },
			figure: {
				kind: "clubs",
				clubs: [
					{ club: "forge", isOut: false },
					{ club: "shoal", isOut: true },
				],
			},
		});
		expect(images(lead)).toEqual(
			expect.arrayContaining(["LCK", "Forge", "Shoal"]),
		);
		const isDim = (name: string) =>
			Boolean(lead.getByRole("img", { name }).closest(".grayscale"));
		expect([isDim("Forge"), isDim("Shoal")]).toEqual([false, true]);
	});

	test("anything else has who it is about and their club", async () => {
		const lead = await drawingOf({
			class: "popularity",
			template: "legend",
			values: { club: "forge", player: "forge-mid" },
			people: [{ kind: "player", id: "forge-mid" }],
			clubs: ["forge"],
		});
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			1,
		);
		expect(images(lead)).toContain("Forge");
	});

	test("news of clubs alone have their logo", async () => {
		const lead = await drawingOf({
			class: "manager",
			template: "youJoined",
			values: { club: "forge" },
			clubs: ["forge"],
		});
		expect(images(lead)).toContain("Forge");
	});

	test.each([
		["kept", 260_000, "+260.000 $", "para fichar, el año que viene"],
		["lost", -156_000, "−156.000 $", "para fichar, el año que viene"],
	])(
		"a decision that ended %s has its mark and what it brought",
		async (outcome, amount, figure, what) => {
			const lead = await drawingOf({
				class: "decision",
				template: outcome === "kept" ? "decisionKept" : "decisionLost",
				values: {
					club: "forge",
					decision: "board-challenge",
					pledge: { kind: "place", target: "final" },
				},
				figure: {
					...{ kind: "outcome", outcome },
					amounts: [{ kind: "transfers", season: "next", amount }],
				},
				link: { to: "team", team: "forge" },
			});
			expect(lead.getByText(figure)).toBeTruthy();
			expect(lead.getByText(what)).toBeTruthy();
			// Over the five of the club.
			expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
				5,
			);
		},
	);

	test("a reader hears who is still in, not only how many (#2234)", async () => {
		const lead = await drawingOf({
			class: "playoffs",
			template: "playoffsOut",
			values: { competition: "LCK", clubs: ["breakwater"], count: 2 },
			figure: {
				kind: "clubs",
				clubs: [
					{ club: "forge", isOut: false },
					{ club: "shoal", isOut: false },
					{ club: "breakwater", isOut: true },
				],
			},
		});
		expect(lead.getByText("Siguen Forge y Shoal")).toBeTruthy();
	});
});
