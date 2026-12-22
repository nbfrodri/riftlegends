import { expect, test } from "../fixtures";
import { careerWithStaff } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 29, U8 (#1441): Carrera > Staff with the three people of a real club, a
// selector open, and after promoting the assistant.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the career's Staff screen", async ({ playwright }, testInfo) => {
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
		await page.getByRole("button", { name: "Staff", exact: true }).click();
		const post = (name: string) => page.getByRole("combobox", { name });
		await expect(post("Head coach")).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-staff.png");
		const assistant = (await post("Assistant coach").innerText()).trim();
		await post("Head coach").press("Enter");
		const option = page.getByRole("option", {
			name: new RegExp(`^${assistant} `),
		});
		await expect(option).toBeVisible();
		await captureScreen(page, "career-staff-select.png");
		await option.click();
		await expect(post("Head coach")).toContainText(assistant);
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-staff-promoted.png");
	} finally {
		await app.close();
	}
});
