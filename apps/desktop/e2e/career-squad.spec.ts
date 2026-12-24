import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

test.use({
	systemLocale: "es-ES",
	seedAssetCache: true,
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
});

test("A1/A2: twelve players fit with the sidebar expanded and the bench is keyboard accessible", async ({
	appWindow: page,
	electronApp,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.getByRole("button", { name: "Continuar", exact: true }).click();
	await page
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await page
		.getByRole("radiogroup", { name: "Liga" })
		.getByText("CBLOL", { exact: true })
		.click();
	await page.getByRole("radio", { name: /paiN Gaming/i }).click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await enterCareer(electronApp, () =>
		page.getByRole("button", { name: "Empezar" }).click(),
	);
	await expect(
		page.getByRole("heading", { level: 1, name: "Inicio" }),
	).toBeFocused();
	await page.getByRole("button", { name: "Plantilla" }).press("Enter");
	const table = page.getByRole("table", { name: "Plantilla" });
	const rows = table.getByRole("row");
	await expect(rows).toHaveCount(13);
	await expect(table.getByRole("img", { name: "Suplente" })).toHaveCount(7);
	await expect(page.getByRole("button", { name: "Contraer" })).toBeVisible();
	await expect(rows.last()).toBeInViewport({ ratio: 1 });
	expect(
		await table.evaluate((node) => {
			for (let el: Element | null = node; el; el = el.parentElement) {
				if (
					el.scrollWidth > el.clientWidth ||
					el.scrollHeight > el.clientHeight
				)
					return false;
			}
			return true;
		}),
	).toBe(true);
	const shots = process.env.RIFT_SQUAD_SHOTS;
	if (shots) {
		await page.mouse.move(0, 0);
		await page.screenshot({ path: `${shots}/1280x720.png` });
		await page.setViewportSize({ width: 1920, height: 1080 });
		await expect(rows.last()).toBeInViewport({ ratio: 1 });
		await page.screenshot({ path: `${shots}/1920x1080.png` });
	}
	await rows.last().press("Enter");
	const card = page.getByRole("dialog");
	// What the player won, real and in the career, and their popularity fit in
	// the card (plan 27, R2; plan 16, U2).
	await expect(
		card
			.getByRole("region", { name: "Palmarés" })
			.getByRole("img", { name: /Antes de la carrera/ }),
	).toBeVisible();
	await expect(card.getByRole("img", { name: /^Popularidad: / })).toBeVisible();
	await page.setViewportSize({ width: 1280, height: 720 });
	await expect
		.poll(() => card.evaluate((node) => node.scrollHeight - node.clientHeight))
		.toBe(0);
	await page.keyboard.press("Escape");
	await expect(rows.last()).toBeFocused();
});
