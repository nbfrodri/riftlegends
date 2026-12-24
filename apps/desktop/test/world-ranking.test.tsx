import type { CareerRanking } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { RankingCard } from "../src/renderer/careers/home/ranking-card";
import { RankingTable } from "../src/renderer/careers/world-ranking";
import { fakeAssets } from "./fake-assets";

afterEach(cleanup);
const rows: CareerRanking["rows"] = [1, 2, 3, 4, 5, 21].map((place) => ({
	place,
	team: `Team ${place}`,
	region: place === 5 ? "LCK" : "LEC",
	bestPlace: 1,
	points: 1500,
	placeChange:
		place === 5
			? { direction: "up", value: 3 }
			: place === 21
				? { direction: "down", value: 20 }
				: { direction: place === 1 ? "new" : "same", value: 0 },
	pointsChange: { direction: "up", value: 41 },
	form: [],
	series: [],
}));
async function show(child: ReactNode, locale = "es-ES") {
	render(
		<I18nextProvider i18n={await createI18n(locale)}>
			<AssetsProvider api={fakeAssets().api}>
				<TooltipProvider>{child}</TooltipProvider>
			</AssetsProvider>
		</I18nextProvider>,
	);
}
const teamName = (id: string) => id;
test("region keeps world places and the managed team highlighted", async () => {
	const user = userEvent.setup();
	await show(
		<RankingTable
			rows={rows}
			mine="Team 5"
			teamName={teamName}
			where={() => ""}
			onOpen={() => {}}
		/>,
	);
	expect(
		(screen.getByRole("radio", { name: "Mundial" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(screen.getByText("Nuevo")).toBeTruthy();
	expect(
		screen.getByLabelText("Baja 20 puestos, del 1.º al 21.º"),
	).toBeTruthy();
	await user.click(screen.getByRole("radio", { name: "LCK" }));
	expect(screen.queryByText("Team 1")).toBeNull();
	const row = screen.getByRole("row", { name: /Team 5/ });
	expect(row.getAttribute("aria-current")).toBe("true");
	expect(
		within(row).getByLabelText("Sube 3 puestos, del 8.º al 5.º"),
	).toBeTruthy();
	expect(within(row).getByLabelText("Gana 41 puntos")).toBeTruthy();
});
test.each([
	["Team 5", [1, 2, 3, 4, 5]],
	["Team 21", [1, 2, 3, 4, 5, 21]],
])(
	"home lists the top five once and only adds the managed outsider (%s)",
	async (mine, places) => {
		const open = vi.fn();
		await show(
			<RankingCard rows={rows} mine={mine} teamName={teamName} open={open} />,
			"en-US",
		);
		expect(
			screen.getAllByText(/^Team /).map(({ textContent }) => textContent),
		).toEqual(places.map((place) => `Team ${place}`));
		const [moved] = screen.getAllByRole("img", { name: /^(Up|Down) / });
		expect(moved?.closest("button")).toBeNull();
		// A place nobody has moved from yet says nothing here.
		expect(screen.queryByText("New")).toBeNull();
		expect(screen.getByText(mine).closest("[aria-current=true]")).toBeTruthy();
		await userEvent.click(screen.getByText(mine));
		expect(open).toHaveBeenCalledOnce();
	},
);

test("the full table keeps a fixed order and announces point changes in English", async () => {
	const field = Array.from({ length: 60 }, (_, i) => ({
		...(rows[4] as CareerRanking["rows"][number]),
		place: i + 1,
		team: `Club ${i + 1}`,
	}));
	await show(
		<RankingTable
			rows={field}
			mine={null}
			teamName={teamName}
			where={() => ""}
			onOpen={() => {}}
		/>,
		"en-US",
	);
	const table = screen.getByRole("table", { name: "World ranking" });
	expect(table.getAttribute("aria-rowcount")).toBe("61");
	expect(within(table).queryByRole("button")).toBeNull();
	expect(
		within(table).getAllByLabelText("Gains 41 points").length,
	).toBeGreaterThan(0);
	expect(table.querySelector("[aria-current=true]")).toBeNull();
});
