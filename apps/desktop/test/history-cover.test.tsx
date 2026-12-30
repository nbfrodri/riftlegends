import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ChampionRows } from "../src/renderer/careers/history/champion-rows";
import { SeasonCover } from "../src/renderer/careers/history/season-cover";
import { champions, club, edition, lec, showHistory } from "./history-fixtures";

afterEach(cleanup);

const cover = (props: Partial<ComponentProps<typeof SeasonCover>> = {}) => (
	<SeasonCover
		competition="LEC"
		editions={lec}
		open={2}
		onOpenEdition={vi.fn()}
		real={false}
		champions={champions}
		places={[
			{ club: club("G2 Esports"), place: 1 },
			{ club: club("Fnatic"), place: 2 },
		]}
		own="Fnatic"
		{...props}
	/>
);

test("a league says which split its champion won, and against whom", async () => {
	await showHistory(cover());
	expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
		"G2 Esportsgana el Summer Split de la LEC",
	);
	expect(screen.getByRole("img", { name: "3 a 2" })).toBeTruthy();
	expect(screen.getByRole("img", { name: "Subcampeón: Fnatic" })).toBeTruthy();
});

test.each([
	["worlds", "es-ES", "T1gana Worlds"],
	["msi", "es-ES", "T1gana el MSI"],
	["first-stand", "es-ES", "T1gana el First Stand"],
	["LCK", "es-ES", "T1gana la LCK"],
	["worlds", "en-US", "T1wins Worlds"],
	["LCK", "en-US", "T1wins the LCK"],
])("%s without splits, in %s", async (competition, locale, text) => {
	await showHistory(
		cover({ competition, editions: [edition("T1", "Gen.G")], open: 0 }),
		locale,
	);
	expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(text);
	expect(screen.queryByRole("radiogroup")).toBeNull();
});

test("every split is there with its winner, and choosing one opens it", async () => {
	const user = userEvent.setup();
	const open = vi.fn();
	await showHistory(cover({ onOpenEdition: open }));
	const splits = within(
		screen.getByRole("radiogroup", { name: "Splits de la LEC" }),
	);
	expect(
		splits
			.getAllByRole<HTMLInputElement>("radio")
			.map(({ checked }) => checked),
	).toEqual([false, false, true]);
	await user.click(splits.getByRole("radio", { name: "Winter Split, Fnatic" }));
	expect(open).toHaveBeenCalledWith(0);
});

test("a split that gives no title is explained", async () => {
	const user = userEvent.setup();
	await showHistory(cover({ competition: "LCK", untitled: "Spring Split" }));
	await user.hover(screen.getByRole("radio", { name: "Winter Split, Fnatic" }));
	expect((await screen.findByRole("tooltip")).textContent).toContain(
		"El Spring Split no tiene campeón: solo reparte las plazas del MSI.",
	);
});

test("the five, their substitute, their coach and the best one", async () => {
	await showHistory(cover());
	expect(
		within(screen.getByRole("list", { name: "Campeones" }))
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent),
	).toEqual([
		"Rooster",
		"SkewMond",
		"PaduckMVP del split y final",
		"Poby",
		"Labrov",
	]);
	expect(screen.getByText("Perkz").parentElement?.textContent).toBe(
		"PerkzHead coach",
	);
	expect(screen.getByText("Jun").parentElement?.textContent).toBe(
		"JunSuplente",
	);
});

test("every champion has the icon of their role, the best one too", async () => {
	await showHistory(cover());
	const icons = within(screen.getByRole("list", { name: "Campeones" }))
		.getAllByRole("listitem")
		.map((item) => item.querySelectorAll("b")[0]?.parentElement)
		.map((name) => name?.querySelector("svg, img")?.outerHTML);
	expect(new Set(icons).size).toBe(5);
	expect(icons.join()).not.toContain("award");
});

test("two different best ones have a line each", async () => {
	await showHistory(
		cover({
			competition: "worlds",
			editions: [edition("G2 Esports", "T1")],
			open: 0,
			champions: { ...champions, finalMvp: "Labrov" },
		}),
	);
	expect(screen.getByText("MVP del torneo")).toBeTruthy();
	expect(screen.getByText("MVP de la final")).toBeTruthy();
});

test("the best of the final has the medal also out of the photo", async () => {
	const { substitutes } = champions;
	await showHistory(
		cover({
			champions: {
				...{ ...champions, substitutes, mvp: null, finalMvp: "Easyhoon" },
				others: [
					{ id: "Easyhoon", name: "Easyhoon", games: 16 },
					{ id: "T0M", name: "T0M", games: 11 },
				],
			},
		}),
	);
	const chip = (name: string) =>
		screen.getByText(name).parentElement?.textContent;
	expect(chip("Easyhoon")).toBe("Easyhoon16 partidasMVP de la final");
	expect(chip("T0M")).toBe("T0M11 partidas");
	expect(chip("Jun")).toBe("JunSuplente");
	expect(screen.getAllByText("MVP de la final")).toHaveLength(1);
});

test("the final standings end in the final of the year", async () => {
	const user = userEvent.setup();
	const final = vi.fn();
	await showHistory(cover({ onOpenFinal: final }));
	const places = within(
		screen.getByRole("list", { name: "Clasificación final" }),
	);
	expect(places.getByRole("img", { name: "G2 Esports" })).toBeTruthy();
	expect(places.getByText("2.º")).toBeTruthy();
	await user.click(screen.getByRole("button", { name: "Ver la final" }));
	expect(final).toHaveBeenCalledOnce();
});

test("a real year has no score nor places, and says where it comes from", async () => {
	await showHistory(
		cover({
			competition: "worlds",
			editions: [edition("FunPlus Phoenix", "G2 Esports", { score: null })],
			open: 0,
			champions: null,
			places: [],
			real: true,
		}),
	);
	expect(screen.getByText("ante")).toBeTruthy();
	expect(screen.getByText("Datos de Leaguepedia")).toBeTruthy();
	expect(screen.queryByRole("list")).toBeNull();
	expect(screen.queryByRole("button", { name: "Ver la final" })).toBeNull();
});

test("the other competitions name the split of each champion", async () => {
	const user = userEvent.setup();
	const open = vi.fn();
	await showHistory(
		<ChampionRows
			own="Fnatic"
			onOpen={open}
			rows={[
				{
					competition: "LEC",
					editions: lec,
					finished: true,
					best: { id: "Paduck", name: "Paduck" },
				},
				{
					competition: "LCS",
					editions: lec.slice(0, 1),
					finished: false,
				},
				{
					competition: "worlds",
					editions: [],
					finished: false,
					starts: "15 oct",
				},
			]}
		/>,
	);
	const row = screen.getByRole("button", { name: /^LEC\b/ });
	expect(within(row).getByText("Summer")).toBeTruthy();
	expect(within(row).getByText("Winter")).toBeTruthy();
	expect(
		within(row).getByRole("img", { name: "Fnatic, campeón del Winter Split" }),
	).toBeTruthy();
	await user.click(row);
	expect(open).toHaveBeenCalledWith("LEC");
	// One in play opens too, on the split it has finished; one to come does not.
	expect(screen.getByRole("button", { name: /^LCS\b/ }).textContent).toContain(
		"En juego",
	);
	expect(screen.queryByRole("button", { name: /Worlds/ })).toBeNull();
	expect(screen.getByText("Empieza el 15 oct")).toBeTruthy();
});

test("a tournament of its own is told by its name", async () => {
	await showHistory(
		cover({
			competition: "LCK",
			editions: [
				edition("Hanwha Life Esports", "Gen.G", {
					split: { name: "LCK Cup", short: "Cup", own: true },
				}),
			],
			open: 0,
		}),
	);
	expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
		"Hanwha Life Esportsgana la LCK Cup",
	);
});

test("who played some games and not the final is there too", async () => {
	await showHistory(
		cover({
			champions: {
				...champions,
				others: [{ id: "Kiin", name: "Kiin", games: 4 }],
			},
		}),
	);
	expect(screen.getByText("Kiin").parentElement?.textContent).toBe(
		"Kiin4 partidas",
	);
});

test("a table that decided the title leaves no final nor source to tell", async () => {
	await showHistory(
		cover({ editions: [edition("T1", null, { score: null })], open: 0 }),
	);
	expect(screen.queryByText("Datos de Leaguepedia")).toBeNull();
	expect(screen.queryByText("ante")).toBeNull();
});

test("the few who are known stand across the whole cover, their names under them", async () => {
	await showHistory(
		cover({
			editions: [edition("FunPlus Phoenix", "G2 Esports", { score: null })],
			open: 0,
			real: true,
			champions: {
				...champions,
				players: champions.players.slice(0, 3),
				substitutes: [],
				coach: null,
				mvp: null,
				finalMvp: null,
			},
		}),
	);
	const photo = document.querySelector<HTMLElement>('[data-slot="team-photo"]');
	const slot = photo?.parentElement;
	// As wide as the cover: neither the photo nor its slot has a width of its own.
	expect(photo?.className).toContain("size-full");
	expect(slot?.className).toContain("size-full");
	expect(slot?.className).not.toContain("flex");
	const middles = within(screen.getByRole("list", { name: "Campeones" }))
		.getAllByRole("listitem")
		.map(({ style }) => Number.parseFloat(style.left));
	const middle = (photo?.clientWidth ?? 0) / 2;
	expect(middles[1]).toBeCloseTo(middle, 0);
	expect((middles[0] ?? 0) + (middles[2] ?? 0)).toBeCloseTo(2 * middle, 0);
});
