import { join } from "node:path";
import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, launchApp, test } from "./fixtures";
import { editCareer, playToNovember } from "./market-stop-flow";

// Plan 17, P8 and P9 (#1743), with the real core: an offseason, from the
// November it opens to its last day. «Continue» stops at both, each dialog
// says how long is left, and it fits in the smallest window.

const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const next = (page: Page) =>
	page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Continue", exact: true });

/** The dialog is whole in the window, and its rows need no scroll. */
async function expectWhole(page: Page, name: string) {
	const box = await dialog(page, name).evaluate((el) => {
		const { top, bottom, left, right } = el.getBoundingClientRect();
		return {
			inside:
				top >= 0 &&
				left >= 0 &&
				bottom <= window.innerHeight &&
				right <= window.innerWidth,
			scrolls: [...el.querySelectorAll("*")].some(
				(part) =>
					getComputedStyle(part).overflowY === "auto" &&
					part.scrollHeight > part.clientHeight + 1,
			),
		};
	});
	expect(box).toEqual({ inside: true, scrolls: false });
}

test("the market stops the career as it opens and on its last day", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(240_000);
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
		);
	let app = await launch();
	let id = "";
	try {
		await app.firstWindow();
		id = await playToNovember(app, {
			team: "forge",
			content: "fictional",
			seed: 5,
		});
	} finally {
		await app.close();
	}
	// Somebody wants the top laner: it waits until the market closes.
	editCareer(join(profileDir, "careers", `${id}.sqlite`), ({ market }) => {
		market.negotiations = [
			{
				offerId: "market-2027-0-shoal-forge-top",
				from: "shoal",
				to: "forge",
				player: "forge-top",
				kind: "transfer",
				round: 1,
				fee: 10_000,
				salary: 900_000,
				years: 2,
				season: 2027,
				window: 0,
				status: "received",
			},
		];
	});

	app = await launch();
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await enterCareer(app, () =>
			page
				.getByRole("region", { name: "Career" })
				.getByRole("button", { name: "Continue" })
				.click(),
		);
		await next(page).click();
		await dialog(page, "Board meeting")
			.getByRole("button", { name: "Close" })
			.click();

		await next(page).click();
		const opens = dialog(page, "The market opens");
		await expect(opens).toContainText("49 days left");
		await expect(opens).toContainText("for signings");
		await expect(
			opens.getByRole("list", { name: "Contract ends this year" }),
		).toBeVisible();
		await expectWhole(page, "The market opens");
		// A long name is cut inside its tile, never drawn over the next one.
		const spills = await opens.locator("li button").evaluateAll((tiles) =>
			tiles.flatMap((tile) => {
				const { left, right } = tile.getBoundingClientRect();
				return [...tile.querySelectorAll("span")]
					.map((part) => part.getBoundingClientRect())
					.filter((part) => part.left < left - 1 || part.right > right + 1)
					.map(() => tile.getAttribute("aria-label"));
			}),
		);
		expect(spills).toEqual([]);
		await opens.getByRole("button", { name: "Close" }).click();

		// It rests on each market day until something new; the last day is one.
		const last = dialog(page, "Last day of the market");
		const news = page.getByRole("dialog", {
			name: /^(News from the market|Something ends today)$/,
		});
		for (let press = 0; press < 7 && !(await last.isVisible()); press++) {
			await next(page).click();
			await expect(last.or(news)).toBeVisible();
			if (await news.isVisible())
				await news.getByRole("button", { name: "Close" }).click();
		}
		await expect(last).toContainText("Closes today");
		await expect(last).toContainText("Without an answer, the offer is lost.");
		await expectWhole(page, "Last day of the market");

		// The row opens the card, where the offer is answered.
		await last.getByRole("button", { name: /Emberjaw Top/ }).click();
		await expect(page.getByRole("dialog")).toHaveCount(2);
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(1);
		await last.getByRole("button", { name: "Go to the market" }).click();
		await expect(page.getByRole("region", { name: "Your turn" })).toContainText(
			"Emberjaw Top",
		);
	} finally {
		await app.close();
	}
});
