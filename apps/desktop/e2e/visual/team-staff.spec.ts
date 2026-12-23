import { expect, test } from "../fixtures";
import { careerWithStaff, openTeamStaff } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 29, U5 (#1935): the staff of a real team, with two open posts on the
// bench, and of one with its eleven posts covered.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the staff of a team", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		full: "Hanwha Life Esports",
		none: "Dplus Kia",
		keep: ["Gen.G"],
	});
	try {
		await page.emulateMedia({ reducedMotion: "reduce" });
		for (const [team, name] of [
			["Gen.G", "team-staff.png"],
			["Hanwha Life Esports", "team-staff-full.png"],
		] as const) {
			await openTeamStaff(page, team);
			await expect(
				page.getByRole("list", { name: "Coaches de posición" }),
			).toBeVisible();
			await page.mouse.move(0, 0);
			await captureScreen(page, name);
		}
	} finally {
		await app.close();
	}
});
