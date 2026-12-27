import { expect, test } from "../fixtures";
import { seedSquad } from "../squad-seed";
import { editedCareer } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 15, A3 (#1890): the contracts of a full squad.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

const TEAM = "PaiN Gaming";

test("the contracts of the squad", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const { app, page } = await editedCareer(
		playwright,
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "es-ES",
			team: TEAM,
		},
		(file) => seedSquad(file, TEAM),
	);
	try {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page
			.getByRole("complementary")
			.first()
			.getByRole("button", { name: "Plantilla" })
			.click();
		const main = page.getByRole("main");
		await main.getByRole("radio", { name: "Contratos" }).check({ force: true });
		await expect(main.getByRole("table", { name: "Contratos" })).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "squad-contracts.png");
	} finally {
		await app.close();
	}
});
