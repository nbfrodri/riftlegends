import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import {
	PlayerPositions,
	SecondaryRoleNote,
	WantedRoles,
} from "../src/renderer/database/player-positions";
import { renderInLocale } from "./render-in-locale";

// Plan 50, U1 and U3: the positions of a player, on the card and in the lists.

afterEach(cleanup);

const mid = { role: "mid", mastery: 100 } as const;
const adc = { role: "bot", mastery: 64 } as const;
const jungle = { role: "jungle", mastery: 53 } as const;

describe("PlayerPositions", () => {
	const items = () => within(screen.getByRole("list")).getAllByRole("listitem");

	test("a player without secondary positions only shows the main one", async () => {
		await renderInLocale(<PlayerPositions positions={[mid]} />);
		expect(screen.getByRole("heading", { name: "Positions" })).toBeTruthy();
		expect(items().map((item) => item.getAttribute("aria-label"))).toEqual([
			"Mid, mastery 100, main position",
		]);
	});

	test("each position shows its icon, name, value and bar, in the order given", async () => {
		await renderInLocale(
			<PlayerPositions positions={[mid, adc, jungle]} />,
			"es-ES",
		);
		expect(items().map((item) => item.getAttribute("aria-label"))).toEqual([
			"Mid, dominio 100, posición principal",
			"ADC, dominio 64",
			"Jungla, dominio 53",
		]);
		expect(items().map((item) => item.textContent)).toEqual([
			"Mid100",
			"ADC64",
			"Jungla53",
		]);
		const [, second] = items();
		expect(second?.querySelector("svg, img")).toBeTruthy();
		expect(
			second?.querySelector<HTMLElement>('[data-slot="mastery-bar"] > span')
				?.style.width,
		).toBe("64%");
	});

	test("the tooltip says what the number means and what playing there costs", async () => {
		await renderInLocale(<PlayerPositions positions={[mid, adc]} />, "es-ES");
		const [main, second] = items().map((item) =>
			item.querySelector<HTMLElement>("[data-tooltip]"),
		);
		expect(main?.tabIndex).toBe(0);
		expect(main?.dataset.tooltipHeading).toBe("Mid: dominio 100 de 100");
		expect(main?.dataset.tooltip).toBe(
			"Es su posición principal: ahí no pierde rendimiento.",
		);
		expect(second?.dataset.tooltipHeading).toBe("ADC: dominio 64 de 100");
		expect(second?.dataset.tooltip).toBe(
			"Ya ha jugado de ADC. Ahí rendiría peor que de Mid: cuanto más dominio y más Versatilidad, menos pierde.",
		);
	});
});

describe("SecondaryRoleNote", () => {
	const player = { role: mid.role, positions: [mid, adc, jungle] };
	const note = (roles: readonly ("bot" | "mid" | "jungle")[]) =>
		renderInLocale(
			<WantedRoles value={roles}>
				<SecondaryRoleNote player={player} />
			</WantedRoles>,
			"es-ES",
		);

	test("names the chosen position that keeps the player in the list", async () => {
		await note(["bot"]);
		expect(screen.getByText("también ADC, dominio 64")).toBeTruthy();
		expect(screen.getByText("64")).toBeTruthy();
	});

	test("with several chosen positions, names the best known one", async () => {
		await renderInLocale(
			<WantedRoles value={["jungle", "bot"]}>
				<SecondaryRoleNote
					player={{
						role: "mid",
						positions: [
							mid,
							{ role: "bot", mastery: 82 },
							{ ...jungle, mastery: 70 },
						],
					}}
				/>
			</WantedRoles>,
			"es-ES",
		);
		expect(screen.getByText("también ADC, dominio 82")).toBeTruthy();
		expect(screen.queryByText("también Jungla, dominio 70")).toBeNull();
	});

	test("says nothing of a position below 60 or of a player in their main one", async () => {
		await note(["jungle"]);
		expect(screen.queryByText(/dominio/)).toBeNull();
		cleanup();
		await note(["mid", "bot"]);
		expect(screen.queryByText(/dominio/)).toBeNull();
	});
});
