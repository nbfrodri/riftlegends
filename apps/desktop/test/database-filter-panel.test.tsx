import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { DatabaseFilterPanel } from "../src/renderer/database/database-filter-panel";
import { EMPTY_DATABASE_FILTERS } from "../src/renderer/database/database-filters";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// #1008: the league filter shows each league's logo, as the selectors of
// «Nueva carrera» do (#608). Decorative: the option's name is its text.

afterEach(cleanup);

async function renderPanel(league: string | null) {
	const assets = fakeAssets({ state: "ready", version: "1.0" });
	assets.api.leagueLogos.mockResolvedValue({
		LCK: "rift-asset://leagues/leagues/lck.png",
	});
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<DatabaseFilterPanel
				filters={{ ...EMPTY_DATABASE_FILTERS, league }}
				onChange={() => {}}
				options={{
					leagues: ["LCK", "LEC"],
					teams: [],
					nationalities: [],
					rating: [50, 90],
				}}
			/>
		</AssetsProvider>,
	);
	await act(async () => assets.logosChanged());
	return userEvent.setup();
}

const logo = (element: HTMLElement) =>
	within(element).queryByRole("img", { hidden: true });

test("each league option shows its logo, or the generic icon without one", async () => {
	const user = await renderPanel(null);
	await user.click(screen.getByRole("combobox", { name: "League" }));
	const option = (name: string) =>
		screen.getByRole("option", { name: new RegExp(`^${name}`) });
	expect(logo(option("LCK"))?.tagName).toBe("IMG");
	expect(logo(option("LEC"))?.tagName).toBe("svg");
	expect(logo(option("All leagues"))).toBeNull();
	// The chosen league is framed, not filled, so its logo keeps its colours.
	expect(option("LCK").classList).toContain("data-selected:text-action");
});

test("the button shows the chosen league's logo", async () => {
	await renderPanel("LCK");
	const button = screen.getByRole("combobox", { name: "League" });
	expect(button.textContent).toBe("LCK");
	expect(logo(button)?.getAttribute("src")).toBe(
		"rift-asset://leagues/leagues/lck.png",
	);
});
