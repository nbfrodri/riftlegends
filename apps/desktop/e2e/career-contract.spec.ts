import { expect, test } from "./fixtures";
import { misfits } from "./player-card-fit";
import { careerWithStaff } from "./team-staff-flow";

// Plan 17 market, A3 and F1 to F3 (#1885): the contract in the card of a player
// fits whole at each stop of its wheel, for another club's and the user's own.

for (const { systemLocale, currency, database, contract } of [
	{
		systemLocale: "es-ES",
		currency: "usd",
		database: "Base de datos",
		contract: "Contrato",
	},
	{
		systemLocale: "en-US",
		currency: "eur",
		database: "Database",
		contract: "Contract",
	},
])
	test(`the contract of a player fits in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await careerWithStaff(playwright, {
			profileDir: testInfo.outputPath("profile"),
			systemLocale,
			full: "Hanwha Life Esports",
			none: "Dplus Kia",
			keep: ["Gen.G"],
		});
		try {
			await page.evaluate(
				(chosen) => localStorage.setItem("riftlegends.currency", chosen),
				currency,
			);
			await page
				.getByRole("complementary")
				.first()
				.getByRole("button", { name: database })
				.click();
			const dialog = page.getByRole("dialog");
			for (const handle of ["Chovy", "Wenbo", "Faker"]) {
				await page.getByRole("searchbox").fill(handle);
				await page.locator("tr[data-row-id]", { hasText: handle }).click();
				await dialog.getByText(contract, { exact: true }).click();
				await expect(
					dialog.getByRole("region", { name: /Gen\.G$/ }),
				).toBeVisible();
				for (const [width, height] of [
					[1280, 720],
					[1920, 1080],
				] as const) {
					await page.setViewportSize({ width, height });
					await expect
						.poll(() => misfits(dialog, 6), `${handle} at ${width}x${height}`)
						.toEqual([]);
				}
				await page.keyboard.press("Escape");
				await expect(dialog).toBeHidden();
			}
		} finally {
			await app.close();
		}
	});
