import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraft } from "./quick-draft-flow";

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

/** Every bought slot of the scope is a generic icon: no real item picture. */
async function expectGenericItems(scope: ReturnType<Page["locator"]>) {
	const groups = scope.getByRole("group", { name: "Objetos", exact: true });
	await expect(groups.first()).toBeVisible();
	const slots = groups.getByRole("img");
	expect(await slots.count()).toBeGreaterThan(0);
	await expect(groups.locator("img")).toHaveCount(0);
	await expect(groups.locator("svg").first()).toBeVisible();
}

/**
 * Plan 46 (#1528): without the network and with a cache that has no item
 * names or icons, the face to face and the result keep the generic items
 * of the real content, and nothing fails.
 */
test("the real content offline draws generic items in the face to face and the result, without errors", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(120_000);
	const errors: string[] = [];
	appWindow.on("pageerror", (error) => errors.push(error.message));
	appWindow.on("console", (message) => {
		// The seeded cache lacks sounds and photos: those misses are expected
		// (#555); the item slots ask for nothing without a cached item.
		if (
			message.type() === "error" &&
			!message.text().startsWith("Failed to load resource")
		)
			errors.push(message.text());
	});
	await appWindow
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await expect(
		appWindow.getByRole("navigation", { name: "Menú principal", exact: true }),
	).toBeVisible({ timeout: 15_000 });
	await playQuickDraft(
		electronApp,
		appWindow,
		1,
		async (screen) => {
			if (screen === "match") {
				await appWindow
					.getByRole("radio", { name: "Cara a cara" })
					.check({ force: true });
				await expectGenericItems(
					appWindow.getByRole("table", { name: "Cara a cara" }),
				);
			}
			if (screen === "series-result") {
				await appWindow.getByRole("tab", { name: "Mapa 1" }).click();
				await appWindow
					.getByRole("button", { name: "Todas las estadísticas" })
					.click();
				await expectGenericItems(
					appWindow
						.locator("[data-slot=alert-dialog]")
						.getByRole("table", { name: /^Estadísticas/ }),
				);
			}
		},
		undefined,
		["Gen.G", "Bilibili Gaming"],
	);
	expect(errors).toEqual([]);
});
