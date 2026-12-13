import type { Item, Role } from "@rift-legends/contracts";
import {
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { ChampionItems } from "../src/renderer/match/champion-progress";
import { realItemBuilds, realItemsFor } from "../src/renderer/match/real-items";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 46 §3.4 (#1528): a slot with a cached real item draws its icon; the
// tooltip and screen readers give its real name and the category the match
// counts. Without the cache, the generic icon of #338.

afterEach(cleanup);

const build: Item[] = ["fighter", "boots", "fighter"];
const lane: Role = "jungle";
// The real items the published builds give Aatrox's first three slots.
const [fighter = "", boots = "", second = ""] = realItemsFor(
	build,
	"Aatrox",
	lane,
	realItemBuilds,
).map((id) => String(id ?? ""));
if (!fighter || !boots || !second) throw new Error("Aatrox needs real items");

/** Names and icons cached for the first two slots; the third has no icon. */
function cached() {
	const assets = fakeAssets({ state: "ready", version: "16.23" });
	assets.api.items.mockResolvedValue({
		[fighter]: { en: "Sundered Sky", es: "Cielo partido", icon: true },
		[boots]: { en: "Plated Steelcaps", es: "Botas de acero", icon: true },
		[second]: { en: "Black Cleaver", es: "Cuchilla negra", icon: false },
	});
	return assets;
}

const slots = () =>
	within(screen.getByRole("group", { name: /items|objetos/i })).getAllByRole(
		"img",
	);

test("a cached real item shows its icon, and its name and category to the tooltip and screen readers", async () => {
	await renderInLocale(
		<AssetsProvider api={cached().api}>
			<ChampionItems items={build} champion="Aatrox" role={lane} />
		</AssetsProvider>,
		"es-ES",
	);
	await waitFor(() =>
		expect(slots()[0]?.getAttribute("aria-label")).toBe(
			"Cielo partido, Luchador",
		),
	);
	const [first, feet, generic] = slots();
	expect(first?.dataset.tooltipHeading).toBe("Cielo partido");
	expect(first?.dataset.tooltip).toBe("Luchador");
	expect(first?.querySelector("img")?.getAttribute("src")).toBe(
		`rift-asset://cdragon/items/${fighter}.png`,
	);
	expect(feet?.getAttribute("aria-label")).toBe("Botas de acero, Botas");
	// No icon in the cache: the generic icon, with the category alone.
	expect(generic?.getAttribute("aria-label")).toBe("Luchador");
	expect(generic?.querySelector("img")).toBeNull();
	expect(generic?.querySelector("svg")).not.toBeNull();
});

test("an icon that fails to load falls back to the generic icon", async () => {
	await renderInLocale(
		<AssetsProvider api={cached().api}>
			<ChampionItems items={build} champion="Aatrox" role={lane} />
		</AssetsProvider>,
	);
	await waitFor(() =>
		expect(slots()[0]?.getAttribute("aria-label")).toBe(
			"Sundered Sky, Fighter",
		),
	);
	const image = slots()[0]?.querySelector("img");
	if (!image) throw new Error("missing icon");
	fireEvent.error(image);
	expect(slots()[0]?.getAttribute("aria-label")).toBe("Fighter");
	expect(slots()[0]?.querySelector("img")).toBeNull();
});

test("without the cache, or for a fictional champion, every slot keeps its generic icon", async () => {
	await renderInLocale(
		<ChampionItems items={build} champion="Aatrox" role={lane} />,
	);
	expect(slots().map((slot) => slot.getAttribute("aria-label"))).toEqual([
		"Fighter",
		"Boots",
		"Fighter",
	]);
	cleanup();
	const assets = cached();
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<ChampionItems items={build} champion="forge-knight" role={lane} />
		</AssetsProvider>,
	);
	await waitFor(() => expect(assets.api.items).toHaveBeenCalled());
	expect(slots().map((slot) => slot.getAttribute("aria-label"))).toEqual([
		"Fighter",
		"Boots",
		"Fighter",
	]);
	expect(
		screen.queryAllByRole("img").some((slot) => slot.querySelector("img")),
	).toBe(false);
});
