import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { closeMarketStops } from "./market-stop-flow";
import {
	careerWithStaff,
	misfits,
	openTeamStaff,
	windowScroll,
} from "./team-staff-flow";

// Plan 29, U6–U8 (#1441): Carrera > Staff, with the real core and content.

const openStaff = (page: Page) =>
	page.getByRole("button", { name: "Staff", exact: true }).click();

test("the assistant promoted to head coach stays there in every view, the next day and after reopening", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(120_000);
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "en-US",
		full: "Hanwha Life Esports",
		none: "Dplus Kia",
		keep: ["Gen.G"],
	});
	try {
		const post = (name: string) => page.getByRole("combobox", { name });
		await openStaff(page);
		const coach = (await post("Head coach").innerText()).trim();
		const assistant = (await post("Assistant coach").innerText()).trim();
		// The live region is there before the first change, for it to be read.
		await expect(page.getByRole("main").getByRole("status")).toHaveCount(1);
		await post("Head coach").press("Enter");
		await page
			.getByRole("option", { name: new RegExp(`^${assistant} `) })
			.click();
		await expect(post("Head coach")).toContainText(assistant);
		await expect(post("Head coach")).toBeFocused();
		await expect(post("Assistant coach")).toContainText("Empty");
		await expect(
			page.getByText(
				`${assistant} moves to Head coach. The Assistant coach post is now empty. ${coach} is left without a post.`,
			),
		).toBeVisible();

		// The club's own page and its card in the Database say the same.
		const promoted = page.getByRole("main").getByRole("button", {
			name: new RegExp(`^${assistant}\\b.*Head coach`),
		});
		await openTeamStaff(page, "Gen.G");
		await expect(promoted).toBeVisible();
		await page.getByRole("button", { name: "Database", exact: true }).click();
		await page.getByRole("radio", { name: "Teams" }).check({ force: true });
		await expect(promoted).toBeVisible();

		// A day later, after the board's meeting and the club's first series.
		const day = page.getByRole("button", { name: "One day" });
		const date = page.getByRole("complementary").locator("time");
		const answer = (dialog: string | RegExp, button: string) =>
			page
				.getByRole("dialog", { name: dialog })
				.getByRole("button", { name: button })
				.click();
		await closeMarketStops(page);
		await day.click();
		await answer("Board meeting", "Close");
		// The market's days come first, one press each (plan 17, W6).
		const series = page.getByRole("dialog", { name: /^Your series against / });
		while (!(await series.isVisible())) {
			const last = await date.getAttribute("datetime");
			await day.click();
			await expect(date).not.toHaveAttribute("datetime", last ?? "", {
				timeout: 60_000,
			});
			// The date moves before the press is over, and the series opens with it.
			await expect(day).toHaveAttribute("aria-disabled", "false");
		}
		const before = await date.getAttribute("datetime");
		await answer(/^Your series against /, "Let the coach play it");
		// The series on screen folds the sidebar, and its date with it (#2239).
		await page
			.getByRole("button", { name: "Back", exact: true })
			.click({ timeout: 60_000 });
		await day.click();
		await expect(date).not.toHaveAttribute("datetime", before ?? "", {
			timeout: 60_000,
		});
		await openStaff(page);
		await expect(post("Head coach")).toContainText(assistant);

		await page.getByRole("button", { name: "Main menu" }).click();
		await enterCareer(app, () =>
			page
				.getByRole("region", { name: "Career" })
				.getByRole("button", { name: "Continue" })
				.click(),
		);
		await openStaff(page);
		await expect(post("Head coach")).toContainText(assistant);
	} finally {
		await app.close();
	}
});

test("twelve people fit from 1280x720 up, in the screen, its selectors and the sidebar", async ({
	playwright,
}, testInfo) => {
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		full: "Gen.G",
		none: "Dplus Kia",
		keep: [],
	});
	try {
		const main = page.getByRole("main");
		await openStaff(page);
		await expect(main.getByRole("combobox")).toHaveCount(12);
		for (const [width, height] of [
			[1280, 720],
			[1366, 768],
			[1920, 1080],
		] as const) {
			await page.setViewportSize({ width, height });
			expect(await misfits(main), `${width}x${height}`).toEqual([]);
			expect(
				await misfits(page.getByRole("complementary")),
				`sidebar at ${width}x${height}`,
			).toEqual([]);
			expect(await windowScroll(page), `${width}x${height}`).toBe(0);
		}
		await page.setViewportSize({ width: 1280, height: 720 });
		// The last coach's selector opens inside the window.
		await main.getByRole("combobox", { name: /\(Support\)$/ }).click();
		await expect(page.getByRole("option")).toHaveCount(13);
		await expect(page.locator('[data-slot="select-content"]')).toBeInViewport({
			ratio: 1,
		});
	} finally {
		await app.close();
	}
});
