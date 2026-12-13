import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { useRealItem } from "../src/renderer/assets/real-item";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

function Probe({ id }: { id: number }) {
	const item = useRealItem(id);
	return <output>{item ? `${item.name} ${item.src}` : "generic"}</output>;
}

function cachedItems() {
	const assets = fakeAssets({ state: "ready", version: "16.23" });
	assets.api.items.mockResolvedValue({
		"3031": { en: "Infinity Edge", es: "Filo infinito", icon: true },
		"3075": { en: "Thornmail", es: "Armadura de espinas", icon: false },
	});
	return assets;
}

test("#1527: a cached item gives its icon and its name in the UI's language", async () => {
	const assets = cachedItems();
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<Probe id={3031} />
		</AssetsProvider>,
		"es-ES",
	);
	await waitFor(() =>
		expect(screen.getByRole("status").textContent).toBe(
			"Filo infinito rift-asset://cdragon/items/3031.png",
		),
	);
	cleanup();
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<Probe id={3031} />
		</AssetsProvider>,
	);
	await waitFor(() =>
		expect(screen.getByRole("status").textContent).toBe(
			"Infinity Edge rift-asset://cdragon/items/3031.png",
		),
	);
});

test("#1527: an item without icon, unknown or outside the cache gives nothing", async () => {
	const assets = cachedItems();
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<Probe id={3075} />
			<Probe id={1001} />
		</AssetsProvider>,
	);
	await waitFor(() => expect(assets.api.items).toHaveBeenCalled());
	for (const output of screen.getAllByRole("status"))
		expect(output.textContent).toBe("generic");
	cleanup();
	await renderInLocale(<Probe id={3031} />);
	expect(screen.getByRole("status").textContent).toBe("generic");
});
