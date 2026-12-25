import type { CareerPlayerHonours } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { Honours } from "../src/renderer/database/card/honours";
import {
	LegendBadge,
	Popularity,
	PopularityAndHonours,
} from "../src/renderer/database/card/popularity";
import type { CoreApi } from "../src/shared/bridge";
import { fakeAssets } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

// Plan 27, R2 and R3 (#1721), and plan 16, U2 (#1997): what a player won and
// how popular it makes them, on their card in a career.

afterEach(cleanup);

const result = (
	event: "worlds" | "msi" | "league",
	year: number,
	tournament: string = event,
) => ({
	event,
	tournament,
	year,
	competition: `${tournament} ${year}`,
	team: "SK Telecom T1",
	club: "T1",
});
const none = { titles: [], lostFinals: [], awards: [], starterYears: [] };
const popularity: CareerPlayerHonours["popularity"] = {
	points: 505_000,
	level: "legend",
	parts: {
		honours: 370_000,
		awards: 50_000,
		starterYears: 10_000,
		peakLevel: 75_000,
	},
	starterYears: 1,
	peakLevel: 90,
};
const today: CareerPlayerHonours["today"] = {
	points: 0,
	level: "unknown",
	parts: { recent: 0, legacy: 0, level: 0 },
};
const course: CareerPlayerHonours["course"] = {
	direction: "steady",
	years: [2026, 2027].map((year) => ({
		year,
		points: 0,
		height: 0,
		cup: null,
		estimated: false,
	})),
	forgotten: 0,
	next: { level: "known", missing: 40_000 },
	below: null,
};
const won: CareerPlayerHonours = {
	real: {
		titles: [
			result("league", 2013, "LCK"),
			result("worlds", 2013),
			result("league", 2015, "LCK"),
			result("league", 2016, "LMS"),
			result("worlds", 2015),
			result("msi", 2016),
		],
		lostFinals: [result("worlds", 2017)],
		awards: [
			{ year: 2013, event: "league", competition: "x", award: "leagueMvp" },
			{ year: 2016, event: "msi", competition: "x", award: "finalsMvp" },
		],
		starterYears: [2013],
	},
	career: { ...none, titles: [result("league", 2027, "LCK")] },
	today,
	course,
	popularity,
};
const nothing: CareerPlayerHonours = {
	real: none,
	career: none,
	today,
	course,
	popularity: {
		points: 0,
		level: "unknown",
		parts: { honours: 0, awards: 0, starterYears: 0, peakLevel: 0 },
		starterYears: 0,
		peakLevel: 61,
	},
};

async function show(past: CareerPlayerHonours, locale = "es-ES") {
	const core: CoreApi = {
		...hostCore(),
		query: async () => ({ ok: true, view: past }),
	};
	const assets = fakeAssets();
	const logo = (id: string) => [id, `rift-asset://leagues/${id}.png`];
	assets.api.leagueLogos.mockResolvedValue(
		Object.fromEntries(["LCK", "MSI", "Worlds"].map(logo)),
	);
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			<LegendBadge sessionId={1} player="Faker" />
			<PopularityAndHonours sessionId={1} player="Faker" />
		</AssetsProvider>,
		core,
		locale,
	);
	return within(
		await screen.findByRole("region", {
			name: locale === "es-ES" ? "Palmarés" : "Honours",
		}),
	);
}

test("R2: a logo and its count for each competition, the most important first", async () => {
	const region = await show(won);
	const titles = await region.findByRole("img", { name: /^2 Worlds/ });
	expect(titles.textContent).toBe("2131");
	await screen.findByText("Leyenda");
	expect(
		[...titles.querySelectorAll("img")].map((logo) => logo.getAttribute("src")),
	).toEqual([
		"rift-asset://leagues/Worlds.png",
		"rift-asset://leagues/MSI.png",
		"rift-asset://leagues/LCK.png",
	]);
	// The LMS has no logo: the generic trophy.
	expect(titles.querySelectorAll("svg")).toHaveLength(1);
});

test("R2: the words of the logos tell the real titles and those of the career apart", async () => {
	const region = await show(won);
	const before =
		"Antes de la carrera: 2 Worlds, 1 MSI, 2 LCK y 1 LMS. Finales perdidas: 1. Premios: 2.";
	const during = "En la carrera: 1 LCK. Finales perdidas: 0. Premios: 0.";
	const titles = await region.findByRole("img", { name: /^2 Worlds/ });
	const label = titles.getAttribute("aria-label");
	expect(label).toContain("2 Worlds, 1 MSI, 3 LCK y 1 LMS.");
	expect(label).toContain(before);
	expect(label).toContain(during);
	const user = userEvent.setup();
	for (let i = 0; i < 2; i++) await user.tab();
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toContain(before);
	expect(tooltip.textContent).toContain(during);
	expect(tooltip.textContent).toContain("Leaguepedia");
});

test("R3: without real honours the card says so, and the career's are the same", async () => {
	const region = await show({ ...won, real: null });
	expect(await region.findByRole("img", { name: /^1 LCK\./ })).toBeTruthy();
	expect(region.getByText("Sin datos anteriores a la carrera")).toBeTruthy();
});

test("between two people, a failure says so in its cell and can be retried", async () => {
	let fails = true;
	const core: CoreApi = {
		...hostCore(),
		query: async () =>
			fails
				? { ok: false, error: { code: "internal-error", params: {} } }
				: { ok: true, view: won },
	};
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<Popularity sessionId={1} player="Faker" />
			<Honours sessionId={1} player="Faker" />
		</AssetsProvider>,
		core,
	);
	const cells = await screen.findAllByRole("button", { name: "Retry" });
	expect(cells).toHaveLength(2);
	fails = false;
	await userEvent.setup().click(cells[0] as Element);
	expect(await screen.findByText("Unknown")).toBeTruthy();
	expect(await screen.findByRole("img", { name: /^2 Worlds/ })).toBeTruthy();
});

test("on the card, a failure is told once for both and can be retried", async () => {
	let fails = true;
	const core: CoreApi = {
		...hostCore(),
		query: async () =>
			fails
				? { ok: false, error: { code: "internal-error", params: {} } }
				: { ok: true, view: won },
	};
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<PopularityAndHonours sessionId={1} player="Faker" />
		</AssetsProvider>,
		core,
	);
	const retry = await screen.findByRole("button", { name: "Retry" });
	// In the flow of the column, not over its neighbours.
	expect(retry.closest(".absolute")).toBeNull();
	fails = false;
	await userEvent.setup().click(retry);
	expect(await screen.findByRole("img", { name: /^2 Worlds/ })).toBeTruthy();
	expect(screen.getByRole("img", { name: /^Popularity: / })).toBeTruthy();
});

test("a player who won nothing, in English", async () => {
	const region = await show(nothing, "en-US");
	expect(await region.findByText("No titles")).toBeTruthy();
	const chart = screen.getByRole("img", { name: /^Popularity: Unknown\./ });
	expect(chart.getAttribute("aria-label")).toBe(
		"Popularity: Unknown. Same as last year. From 2026 to 2027. To reach Known: 4",
	);
	expect(screen.queryByText("Legend")).toBeNull();
});

const faker: CareerPlayerHonours = {
	...won,
	today: {
		points: 474_000,
		level: "star",
		parts: { recent: 113_000, legacy: 321_000, level: 40_000 },
	},
	course: {
		direction: "down",
		years: [
			{ year: 2025, points: 0, height: 0, cup: "worlds", estimated: true },
			{
				year: 2026,
				points: 540_000,
				height: 35_000,
				cup: null,
				estimated: false,
			},
			{
				year: 2027,
				points: 474_000,
				height: 34_083,
				cup: null,
				estimated: false,
			},
		],
		forgotten: 66_000,
		next: null,
		below: { level: "popular", margin: 294_000 },
	},
};
const chartOf = async () =>
	screen.findByRole("img", { name: /^Popularidad: / });

test("J4: today's word goes down while the badge of a legend stays (#2019)", async () => {
	await show(faker);
	const chart = await chartOf();
	expect(chart.getAttribute("aria-label")).toBe(
		"Popularidad: Estrella. Baja desde el año pasado. De 2025 a 2027. Antes de tu carrera, estimado con su nivel inicial. Lo ganado en cinco años: 11,3. Su legado: 32,1. Su nivel, si es titular: 4. Margen antes de bajar a Popular: 29,4. Se olvida el año que viene si no gana nada: 6,6",
	);
	expect(
		screen.getByRole("region", { name: "Popularidad" }).textContent,
	).toContain("Estrella");
	const badge = screen.getByRole("img", { name: /^Leyenda/ });
	expect(badge.getAttribute("aria-label")).toBe(
		"Leyenda. Por todo lo que ganó en su carrera. No se pierde nunca. 50,5 puntos. Títulos y finales: 37. Premios: 5. 1 año de titular: 1. Mejor nivel, 90: 7,5",
	);
});

test("the tooltip opens from the keyboard with what adds up today", async () => {
	await show(faker);
	await chartOf();
	const user = userEvent.setup();
	for (let i = 0; i < 3; i++) await user.tab();
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toContain("Su legado32,1");
	expect(tooltip.textContent).toContain("Margen antes de bajar a Popular29,4");
	expect(tooltip.textContent).toContain("−6,6");
});

test("the curve marks the years nobody kept and the next word", async () => {
	await show({
		...faker,
		today: { ...faker.today, level: "popular" },
		course: { ...faker.course, next: { level: "star", missing: 10_000 } },
	});
	const chart = await chartOf();
	expect(chart.querySelectorAll('[data-slot="estimated"]')).toHaveLength(1);
	expect(chart.querySelectorAll('[data-slot="next"]')).toHaveLength(1);
	expect(chart.getAttribute("aria-label")).toContain(
		"Le faltan para Estrella: 1",
	);
	cleanup();
	await show(faker);
	expect((await chartOf()).querySelectorAll('[data-slot="next"]')).toHaveLength(
		0,
	);
});

test.each([
	["unknown", "Desconocido", 1],
	["known", "Conocido", 2],
	["popular", "Popular", 3],
	["star", "Estrella", 4],
] as const)("between two people, %s reads %s", async (level, name, steps) => {
	const core: CoreApi = {
		...hostCore(),
		query: async () => ({
			ok: true,
			view: { ...faker, today: { ...today, level } },
		}),
	};
	await renderWithCore(
		<Popularity sessionId={1} player="Faker" />,
		core,
		"es-ES",
	);
	expect(await screen.findByText(name)).toBeTruthy();
	const filled = [
		...document.querySelectorAll('[data-slot="popularity-step"]'),
	].map((step) => step.classList.contains("bg-action"));
	expect(filled).toEqual([1, 2, 3, 4].map((step) => step <= steps));
});
