import type { CareerPlayerCareer } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { HonoursWall } from "../src/renderer/careers/history/honours-wall";
import { LifeChart } from "../src/renderer/careers/history/life-chart";
import { PlaceChart } from "../src/renderer/careers/history/place-chart";
import type { ChartYear } from "../src/renderer/careers/history/place-layout";
import { playerLife } from "../src/renderer/careers/history/player-life";
import { YearPoster } from "../src/renderer/careers/history/year-poster";
import { YearStrip } from "../src/renderer/careers/history/year-strip";
import { playerCareer } from "./history-answers";
import {
	champions,
	club,
	edition,
	honour,
	lec,
	showHistory,
} from "./history-fixtures";

afterEach(cleanup);

function Strip() {
	const [year, setYear] = useState(2031);
	return (
		<YearStrip
			first={2011}
			last={2035}
			year={year}
			careerFrom={2026}
			champions={new Map([[2030, club("Hanwha Life Esports")]])}
			onPick={setYear}
		/>
	);
}

test("the strip walks through every year with the arrow keys", async () => {
	const user = userEvent.setup();
	await showHistory(<Strip />);
	const chosen = () =>
		screen
			.getAllByRole<HTMLInputElement>("radio")
			.find(({ checked }) => checked)
			?.getAttribute("aria-label");
	await user.click(
		screen.getByRole("radio", {
			name: "2030, Hanwha Life Esports gana Worlds",
		}),
	);
	expect(chosen()).toBe("2030, Hanwha Life Esports gana Worlds");
	for (let year = 2029; year >= 2024; year--) {
		await user.keyboard("{ArrowLeft}");
		expect(chosen()).toBe(String(year));
	}
});

const wall = (onOpen = vi.fn()) => (
	<HonoursWall
		competitions={["worlds", "LEC"]}
		years={[2025, 2026, 2027]}
		careerFrom={2026}
		club="G2 Esports"
		resultOf={(competition, year) => {
			if (year === 2027) return { editions: lec.slice(0, 1), finished: false };
			if (competition === "LEC") return { editions: lec, finished: true };
			return year === 2025
				? {
						editions: [edition("T1", "KT Rolster", { score: null })],
						finished: true,
					}
				: undefined;
		}}
		onOpen={onOpen}
	/>
);

test("each cell of the wall tells its champions and opens that year", async () => {
	const user = userEvent.setup();
	const open = vi.fn();
	await showHistory(wall(open));
	const cell = screen.getByRole("button", {
		name: "LEC 2026. Summer Split: G2 Esports 3 – 2 Fnatic. Winter Split: Fnatic 3 – 1 G2 Esports. Spring Split: G2 Esports 3 – 1 Movistar KOI",
	});
	await user.click(cell);
	expect(open).toHaveBeenCalledWith("LEC", 2026);
	expect(
		screen.getByRole("button", {
			name: "Worlds 2025. T1 ante KT Rolster",
		}),
	).toBeTruthy();
});

test("the tooltip of a real year says what is known of it", async () => {
	const user = userEvent.setup();
	await showHistory(wall());
	await user.hover(screen.getByRole("button", { name: /^Worlds 2025/ }));
	expect((await screen.findByRole("tooltip")).textContent).toContain(
		"Antes de tu carrera solo constan",
	);
});

test("the wall is one stop of the tab key, and the arrows walk it", async () => {
	const user = userEvent.setup();
	await showHistory(wall());
	await user.tab();
	const at = () => document.activeElement?.getAttribute("aria-label");
	expect(at()).toMatch(/^Worlds 2025/);
	// 2026 has no Worlds yet: the arrow goes on to the next one.
	await user.keyboard("{ArrowRight}");
	expect(at()).toMatch(/^Worlds 2027/);
	await user.keyboard("{ArrowDown}{ArrowLeft}");
	expect(at()).toMatch(/^LEC 2026/);
	await user.keyboard("{ArrowUp}");
	expect(at()).toMatch(/^LEC 2026/);
	await user.tab();
	expect(document.activeElement).toBe(document.body);
});

test("the wall says what the club has won", async () => {
	await showHistory(wall());
	const lit = document.querySelectorAll("[data-lit=true]");
	// Summer and Spring of both years.
	expect(lit).toHaveLength(4);
});

const years: ChartYear[] = [
	{
		year: 2025,
		place: null,
		titles: [honour("LCK", "LCK 2025", "league")],
		lostFinals: [],
		coach: null,
	},
	{
		year: 2026,
		place: 5,
		titles: [],
		lostFinals: [honour("msi", "MSI", "msi")],
		coach: { id: "a", name: "CvMax" },
	},
	{
		year: 2027,
		place: 1,
		titles: [
			honour("LCK", "LCK, Winter Split"),
			honour("LCK", "LCK, Summer Split"),
		],
		lostFinals: [],
		coach: { id: "a", name: "CvMax" },
	},
];

test("each year of the chart says its place and what was won and lost", async () => {
	const user = userEvent.setup();
	const pick = vi.fn();
	await showHistory(
		<PlaceChart
			club={club("Dplus Kia")}
			years={years}
			league="LCK"
			careerFrom={2026}
			year={2027}
			onPick={pick}
		/>,
	);
	const all = within(
		screen.getByRole("radiogroup", { name: "Año a año" }),
	).getAllByRole<HTMLInputElement>("radio");
	expect(all.map((radio) => radio.getAttribute("aria-label"))).toEqual([
		"2025. Campeón: LCK 2025",
		"2026. 5.º de la LCK. Final perdida: MSI",
		"2027. 1.º de la LCK. Campeón: LCK, Winter Split. Campeón: LCK, Summer Split",
	]);
	expect(all[2]?.checked).toBe(true);
	await user.click(all[1] as HTMLElement);
	expect(pick).toHaveBeenCalledWith(2026);
	expect(
		screen.getByRole("img", { name: "CvMax, head coach de 2026 a 2027" }),
	).toBeTruthy();
});

test("the poster of a year: what they won, who lost and who played", async () => {
	await showHistory(
		<YearPoster
			club={club("Dplus Kia")}
			year={2032}
			titles={[honour("LCK", "LCK, Summer Split")]}
			lostFinals={[{ ...honour("msi", "MSI", "msi"), winner: club("T1") }]}
			place={1}
			league="LCK"
			coach={{ id: "x", name: "Andil" }}
			players={champions.players}
			mvp="Paduck"
		/>,
	);
	expect(screen.getByRole("heading", { name: "2032" })).toBeTruthy();
	expect(
		screen.getByRole("img", { name: "Campeón: LCK, Summer Split" }),
	).toBeTruthy();
	expect(
		screen.getByRole("img", { name: "Final perdida con T1: MSI" }),
	).toBeTruthy();
	expect(
		within(screen.getByRole("list", { name: "Equipo de 2032" }))
			.getAllByRole("listitem")
			.map((item) => item.querySelector("b")?.textContent),
	).toEqual(["Rooster", "SkewMond", "Poby", "Paduck", "Labrov"]);
	expect(screen.getByText("Andil")).toBeTruthy();
	expect(
		screen.getByRole("img", { name: "MVP" }).closest("li")?.querySelector("b")
			?.textContent,
	).toBe("Paduck");
});

test.each([
	["with a place", 9, "9.º de la LCK"],
	["of a real year", null, "Sin títulos ni finales"],
])("a year without honours %s says so", async (_, place, text) => {
	await showHistory(
		<YearPoster
			club={club("HANJIN BRION")}
			year={2026}
			titles={[]}
			lostFinals={[]}
			place={place}
			league="LCK"
			coach={null}
			players={[]}
			mvp={null}
		/>,
	);
	expect(screen.getByText(text)).toBeTruthy();
	expect(screen.queryByRole("list", { name: /Equipo/ })).toBeNull();
});

async function showLife(career: CareerPlayerCareer) {
	const { t } = await createI18n("es-ES");
	await showHistory(
		<LifeChart
			life={playerLife({ t, teamName: (id) => id }, career)}
			leagueOf={() => "LCK"}
			year={2025}
			onPick={vi.fn()}
		/>,
	);
	const user = userEvent.setup();
	return async (year: string) => {
		await user.hover(
			screen.getByRole("radio", { name: new RegExp(`^${year}`) }),
		);
		return waitFor(() => {
			const tip = screen.getByRole("tooltip").textContent;
			expect(tip).toContain(year);
			return tip;
		});
	};
}

test("a season he spent without a game says so, and is not a real year", async () => {
	const tooltip = await showLife({
		...playerCareer,
		years: playerCareer.years.filter(({ year }) => year !== 2026),
	});
	expect(await tooltip("2025")).toContain("Antes de tu carrera");
	expect(await tooltip("2026")).toBe(
		"2026No jugó ninguna partida en todo el año.",
	);
});

test("without a career, nothing is said of one", async () => {
	const tooltip = await showLife({
		...playerCareer,
		firstSeason: null,
		years: playerCareer.years.filter(({ real }) => real),
	});
	expect(await tooltip("2025")).not.toContain("carrera");
});
