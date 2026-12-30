import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { careersCore } from "./careers-core";
import { newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";

// What the cover draws of each kind of story (plan 22; #2255): its people, its
// clubs by their logo and, in its band, the one figure it is known by.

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

/** The five of a photo, from left to right, for a reader. */
const fiveOf = (scope: Awaited<ReturnType<typeof drawingOf>>) =>
	scope.getAllByRole("listitem").map(({ textContent }) => textContent);
const plain = (text: string | null | undefined) =>
	(text ?? "").replace(/[\u00a0\u202f]/g, " ");

const FORGE = "M8 12h52L49 23H20zm12 16h27L36 39H23zm4 16h9l-4 13z";

describe("the drawing of", () => {
	const sides = [
		{ club: "shoal", player: "shoal-mid", games: 2 },
		{ club: "forge", player: "forge-mid", games: 1 },
	];

	test("an upset has both players and the odds it had", async () => {
		const lead = await drawingOf({
			class: "upset",
			template: "upset",
			values: { club: "shoal", rival: "forge", percent: 14 },
			figure: { kind: "series", sides, chance: 1_450 },
		});
		expect(lead.getByText("14 %")).toBeTruthy();
		expect(lead.getByText("de ganar")).toBeTruthy();
		expect(images(lead)).toEqual(expect.arrayContaining(["Shoal", "Forge"]));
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
		const [winner, loser] = jerseys(lead);
		// Shoal's best was Forge's own top that day: not the same jersey.
		expect(winner).toBeTruthy();
		expect(winner).not.toBe(loser);
	});

	test("a title has its five, the MVP in the middle, and its competition", async () => {
		const players = ["top", "jungle", "mid", "bot", "support"].map(
			(role) => `forge-${role}`,
		);
		const lead = await drawingOf({
			class: "title",
			template: "titleMvp",
			values: {
				...{ club: "forge", rival: "shoal", competition: "msi" },
				...{ player: "forge-top", score: [3, 1] },
			},
			fives: [{ club: "forge", players }],
			figure: { kind: "series", sides: [sides[1], sides[0]], chance: 6_000 },
		});
		expect(lead.getByText("3–1")).toBeTruthy();
		expect(images(lead)).toEqual(expect.arrayContaining(["MSI", "Forge"]));
		expect(fiveOf(lead)).toEqual([
			...["Slagwick", "Kilnara", "Emberjaw", "Ruvo", "Temperin"],
		]);
	});

	test("a final to play has someone of each club", async () => {
		const five = (club: string) => ({
			club,
			players: ["top", "jungle", "mid", "bot", "support"].map(
				(role) => `${club}-${role}`,
			),
		});
		const lead = await drawingOf({
			class: "playoffs",
			template: "playoffsFinal",
			values: { club: "forge", rival: "shoal", competition: "LCK" },
			fives: [five("forge"), five("shoal")],
			figure: { kind: "clubs", clubs: [] },
		});
		expect(lead.getByText("Final")).toBeTruthy();
		expect(images(lead).filter((name) => /^Retrato/.test(name))).toHaveLength(
			2,
		);
		expect(jerseys(lead)[0]).toBe(FORGE);
		expect(jerseys(lead)[1]).not.toBe(FORGE);
	});

	test("a streak has its five and, alone in the page, its series", async () => {
		const lead = await drawingOf({
			class: "streak",
			template: "streakLosses",
			values: { club: "forge", rival: "shoal", count: 5, score: [1, 2] },
			fives: [{ club: "forge", players: ["forge-top", "forge-jungle"] }],
			figure: {
				kind: "run",
				series: [
					{ rival: "nightjar", score: [0, 2] },
					{ rival: "shoal", score: [1, 2] },
				],
			},
		});
		expect(fiveOf(lead)).toEqual(["Emberjaw", "Slagwick"]);
		expect(lead.getByText("0–2")).toBeTruthy();
		expect(lead.getByText("1–2")).toBeTruthy();
		expect(images(lead)).toEqual(
			expect.arrayContaining(["Forge", "Nightjar", "Shoal"]),
		);
	});

	test("a move has both clubs, from the left to the right", async () => {
		const lead = await drawingOf({
			class: "transfer",
			template: "transferFree",
			values: { club: "forge", rival: "shoal", player: "forge-top" },
			people: [{ kind: "player", id: "forge-top" }],
			figure: { kind: "move", from: "shoal", to: "forge", until: 2028 },
		});
		expect(images(lead)).toEqual([
			"Shoal",
			expect.stringMatching(/^Retrato/),
			"Forge",
		]);
		expect(lead.getByText("Libre")).toBeTruthy();
	});

	test("someone who leaves a club has only that one", async () => {
		const lead = await drawingOf({
			class: "transfer",
			template: "expired",
			values: { club: "forge", player: "forge-top" },
			people: [{ kind: "player", id: "forge-top" }],
			figure: { kind: "move", from: "forge", to: null, until: null },
		});
		expect(images(lead)).toEqual(["Forge", "Retrato de Emberjaw"]);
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
		expect(images(lead).filter((name) => name === "Forge")).toHaveLength(5);
		expect(lead.getByText("Temperin")).toBeTruthy();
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
		for (const rating of ["8,0", "8,1", "8,2", "8,3"])
			expect(lead.getByText(rating)).toBeTruthy();
		// The best one, also in the band.
		expect(lead.getAllByText("8,4")).toHaveLength(2);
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
			...["Shoal", "Forge", "LCK"],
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

	test("the first of the world has its five", async () => {
		const lead = await drawingOf({ clubs: ["forge"] });
		// Those of today, if the career does not keep who played.
		expect(fiveOf(lead)).toHaveLength(5);
		expect(lead.getByText("1.º")).toBeTruthy();
		expect(lead.getByText("del mundo")).toBeTruthy();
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
		expect(lead.getAllByText(/3,20 M\$/).length).toBeGreaterThan(0);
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
		expect(images(lead)).toContain("Confianza de su directiva");
	});

	test.each([
		["managerSacked", { manager: { id: "manager-1", nick: "Vexel" } }],
		["managerHired", { hired: { id: "manager-1", nick: "Vexel" } }],
	])("%s draws its manager, who never has a photo", async (template, who) => {
		const lead = await drawingOf({
			class: "manager",
			template,
			values: { club: "shoal", ...who },
			people: [{ kind: "manager", id: "manager-1" }],
			clubs: ["shoal"],
		});
		expect(images(lead)).toContain("Retrato de Vexel");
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

	test("the clubs of a league that go to an event are together", async () => {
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
		expect(plain(lead.getByText("plazas").parentElement?.textContent)).toBe(
			"3 plazas",
		);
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
			Boolean(lead.getByRole("img", { name }).closest("[class*=grayscale]"));
		expect([isDim("Forge"), isDim("Shoal")]).toEqual([false, true]);
	});

	test.each([
		["eventThrough", "pasan"],
		["eventUnbeaten", "invictos"],
	])("%s has the clubs that go on, and how many", async (template, label) => {
		const clubs = ["forge", "shoal", "nightjar"];
		const lead = await drawingOf({
			class: "event",
			template,
			values: { competition: "msi", clubs },
			figure: {
				kind: "clubs",
				clubs: clubs.map((club) => ({ club, isOut: false })),
			},
		});
		expect(lead.getByText("3")).toBeTruthy();
		expect(lead.getByText(label)).toBeTruthy();
		expect(images(lead)).toEqual(["Forge", "Shoal", "Nightjar", "MSI"]);
	});

	test("a draw has its two clubs face to face", async () => {
		const lead = await drawingOf({
			class: "event",
			template: "eventDraw",
			values: { club: "forge", rival: "shoal", competition: "msi" },
			figure: {
				kind: "clubs",
				clubs: ["forge", "shoal"].map((club) => ({ club, isOut: false })),
			},
		});
		expect(images(lead)).toEqual(["Forge", "Shoal", "MSI"]);
		expect(lead.getByText("1.ª")).toBeTruthy();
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

	test("a manager without a name is in a suit of the club", async () => {
		const lead = await drawingOf({
			class: "manager",
			template: "youJoined",
			values: { club: "forge" },
			clubs: ["forge"],
		});
		expect(images(lead)).toContain("Forge");
		expect(lead.getByText("Nuevo")).toBeTruthy();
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
			expect(fiveOf(lead)).toHaveLength(5);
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
