import { expect, test } from "../fixtures";
import { busyWindow, seedMarket } from "../market-seed";
import { editedCareer } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 17, G1 and V1 (#1887, #1888): the negotiations and the moves of a busy
// window, and the staff (plan 29, U6; #1943).

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

for (const [view, [role, name], file] of [
	[
		"Negociaciones",
		["region", { name: "Te toca responder" }],
		"market-talks.png",
	],
	["Movimientos", ["list", { name: "Llegan" }], "market-moves.png"],
	["Staff", ["table", { name: "Todo el staff" }], "market-staff.png"],
] as const)
	test(`the view ${view}`, async ({ playwright }, testInfo) => {
		test.setTimeout(120_000);
		const { app, page } = await editedCareer(
			playwright,
			{ profileDir: testInfo.outputPath("profile"), systemLocale: "es-ES" },
			(saved) => seedMarket(saved, busyWindow),
		);
		try {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page
				.getByRole("complementary")
				.first()
				.getByRole("button", { name: "Mercado" })
				.click();
			const main = page.getByRole("main");
			await main.getByRole("radio", { name: view }).check({ force: true });
			await expect(main.getByRole(role, name).first()).toBeVisible();
			await page.mouse.move(0, 0);
			await captureScreen(page, file);
		} finally {
			await app.close();
		}
	});
