import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { MarketFilterPanel } from "../src/renderer/market-filter-panel";
import {
	EMPTY_FILTERS,
	type MarketFilters,
} from "../src/renderer/market-filters";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// #1018: the market filters by league, with each league's logo, as the
// database does (#1008).

afterEach(cleanup);

async function renderPanel(
	filters: Partial<MarketFilters>,
	onChange: (filters: MarketFilters) => void = () => {},
) {
	const assets = fakeAssets({ state: "ready", version: "1.0" });
	assets.api.leagueLogos.mockResolvedValue({
		LCK: "rift-asset://leagues/leagues/lck.png",
	});
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<MarketFilterPanel
				filters={{ ...EMPTY_FILTERS, ...filters }}
				onChange={onChange}
				leagues={["LCK", "LEC"]}
				teams={[]}
				age={[17, 30]}
				rating={[50, 90]}
			/>
		</AssetsProvider>,
	);
	await act(async () => assets.logosChanged());
	return userEvent.setup();
}

const logo = (element: HTMLElement) =>
	within(element).queryByRole("img", { hidden: true });

test("each league option shows its logo, framed when chosen", async () => {
	const user = await renderPanel({});
	await user.click(screen.getByRole("combobox", { name: "League" }));
	const option = (name: string) =>
		screen.getByRole("option", { name: new RegExp(`^${name}`) });
	expect(logo(option("LCK"))?.tagName).toBe("IMG");
	expect(logo(option("LEC"))?.tagName).toBe("svg");
	expect(logo(option("All leagues"))).toBeNull();
	expect(option("LCK").classList).toContain("data-selected:text-action");
});

test("the button shows the chosen league's logo", async () => {
	await renderPanel({ league: "LCK" });
	const button = screen.getByRole("combobox", { name: "League" });
	expect(button.textContent).toBe("LCK");
	expect(logo(button)?.getAttribute("src")).toBe(
		"rift-asset://leagues/leagues/lck.png",
	);
});

test("choosing a league drops the team of another league", async () => {
	const onChange = vi.fn();
	const user = await renderPanel({ team: "T1", roles: ["mid"] }, onChange);
	await user.click(screen.getByRole("combobox", { name: "League" }));
	await user.click(screen.getByRole("option", { name: /^LEC/ }));
	expect(onChange).toHaveBeenCalledWith({
		...EMPTY_FILTERS,
		roles: ["mid"],
		league: "LEC",
		team: null,
	});
});
