import { enterCareer } from "../career-entry-flow";
import { expect, launchApp, test } from "../fixtures";
import { playToNovember } from "../market-stop-flow";
import { captureScreen } from "./capture";

test.skip(process.platform !== "linux", "Linux visual baselines");

test("E17: the squad after its first year", async ({
	playwright,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
		);
	const first = await launch();
	try {
		await first.firstWindow();
		await playToNovember(first, {
			team: "forge",
			content: "fictional",
			seed: 5,
		});
	} finally {
		await first.close();
	}
	const app = await launch();
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await enterCareer(app, () =>
			page
				.getByRole("region", { name: "Carrera" })
				.getByRole("button", { name: "Continuar" })
				.click(),
		);
		const name = "Evolución de la plantilla";
		await page.getByRole("button", { name: new RegExp(name) }).click();
		const report = page.getByRole("dialog", { name });
		await expect(report.getByRole("row").nth(1)).toBeVisible();
		expect(
			await report.evaluate((box) =>
				[box, ...box.querySelectorAll("div, table")].every(
					(el) =>
						el.scrollWidth <= el.clientWidth &&
						el.scrollHeight <= el.clientHeight,
				),
			),
		).toBe(true);
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-development.png");
	} finally {
		await app.close();
	}
});
