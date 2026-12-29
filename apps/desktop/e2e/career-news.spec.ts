import { careerWithNews } from "./career-news-flow";
import { expect, test } from "./fixtures";

// Plan 22, U1 and U2 (#2044): the notice of Home opens the news of the week,
// any story can lead, and the keyboard walks the season.

const SIZES = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
];

test("Home tells the week once and the news tell the rest", async ({
	playwright,
}, info) => {
	const { app, page, resume } = await careerWithNews(playwright, {
		profileDir: info.outputPath("profile"),
		systemLocale: "en-US",
	});
	try {
		const sidebar = page.getByRole("complementary", { name: "Sidebar" });
		const notice = page
			.getByRole("list", { name: "Alerts" })
			.getByRole("button", { name: /world number 1/ });
		await expect(notice).toHaveCount(1);
		await notice.click();

		await expect(
			page.getByRole("heading", { level: 1, name: "News" }),
		).toBeVisible();
		await expect(sidebar.getByRole("button", { name: "News" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		const lead = page.getByRole("heading", { level: 2 });
		const others = page
			.getByRole("list", { name: "More news" })
			.getByRole("button");
		await expect(others).toHaveCount(2);
		const main = await lead.innerText();
		const picked = others.last();
		const title = await picked.locator("b").last().innerText();
		await picked.focus();
		await page.keyboard.press("Enter");
		await expect(lead).toHaveText(title);
		await expect(picked).toBeFocused();
		await expect(picked.locator("b").last()).toHaveText(main);

		const all = page.getByRole("main");
		for (const size of SIZES) {
			await page.setViewportSize(size);
			await expect(picked).toBeInViewport({ ratio: 1 });
			await expect
				.poll(
					() =>
						all.evaluate(
							(el) =>
								el.scrollWidth <= el.clientWidth &&
								el.scrollHeight <= el.clientHeight,
						),
					JSON.stringify(size),
				)
				.toBe(true);
		}

		const weeks = page
			.getByRole("radiogroup", { name: "Week" })
			.getByRole("radio");
		await weeks.last().focus();
		await page.keyboard.press("ArrowLeft");
		await expect(lead).toHaveText("A quiet week");
		await expect(weeks.nth(-2)).toBeFocused();
		await page.keyboard.press("ArrowLeft");
		await expect(lead).toHaveText("Shoal, world number 1");
		await page.keyboard.press("Home");
		await expect(lead).toHaveText("Your career starts here");
		await page.keyboard.press("End");
		await expect(lead).toHaveText(main);

		const bars = page.getByRole("radiogroup", { name: "Week" }).locator("i");
		const heights = () =>
			bars.evaluateAll((items) => items.map((i) => i.style.height));
		const before = await heights();
		await sidebar.getByRole("button", { name: "Main menu" }).click();
		await resume();
		await expect(
			page.getByRole("button", { name: "World ranking" }),
		).toBeVisible();
		await expect(notice).toHaveCount(0);
		await sidebar.getByRole("button", { name: "News" }).click();
		await expect(lead).toHaveText(main);
		await expect.poll(heights).toEqual(before);
	} finally {
		await app.close();
	}
});
