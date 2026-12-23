import { expect, test } from "./fixtures";
import { careerWithStaff, openTeamStaff } from "./team-staff-flow";

// #1935: the Staff view of the team page. Its worst case is a team with its
// eleven posts covered; the usual one has two people.

test("a team's staff fits at 1280x720 and opens its cards", async ({
	playwright,
}, testInfo) => {
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "en-US",
		full: "Hanwha Life Esports",
		none: "Dplus Kia",
		crowd: "T1",
		keep: ["Gen.G", "Oh My God"],
	});
	try {
		const main = page.getByRole("main");
		/** What scrolls, spills out of its card or reads cut in the page. */
		const misfits = () =>
			main.evaluate((root) =>
				[root, ...root.querySelectorAll("*")]
					.filter((el) => {
						const { overflowX, overflowY } = getComputedStyle(el);
						const box =
							el.matches("button") || /auto|scroll/.test(overflowX + overflowY);
						return (
							((box || el.matches(".truncate")) &&
								el.scrollWidth > el.clientWidth + 1) ||
							(box && el.scrollHeight > el.clientHeight + 1)
						);
					})
					.map((el) => el.textContent),
			);
		/** How far the window itself scrolls: only what is inside may. */
		const windowScroll = () =>
			page.evaluate(
				() =>
					document.documentElement.scrollHeight -
					document.documentElement.clientHeight,
			);
		const coaches = main.getByRole("list", { name: "Position coaches" });

		await openTeamStaff(page, "Gen.G");
		await expect(main.getByRole("button", { name: /^Ryu / })).toBeVisible();
		await expect(coaches.getByText("Not hired")).toHaveCount(5);
		// Few people: their rows are tall enough for the five areas.
		await expect(
			main
				.getByRole("button", { name: /^Lyn / })
				.getByText("Mentality", { exact: true }),
		).toBeVisible();
		expect(await misfits()).toEqual([]);

		// A vacant post stays small: one person's spare room is not for it.
		await page.setViewportSize({ width: 1920, height: 1080 });
		const vacant = () =>
			coaches
				.getByRole("listitem")
				.first()
				.evaluate((el) => el.clientHeight);
		const besideThree = await vacant();
		await openTeamStaff(page, "Oh My God");
		await expect(
			main.getByRole("button", { name: /^Yondaime / }),
		).toBeVisible();
		expect(await vacant()).toBe(besideThree);
		await page.setViewportSize({ width: 1280, height: 720 });

		await openTeamStaff(page, "Hanwha Life Esports");
		await expect(coaches.getByRole("button")).toHaveCount(5);
		await expect(main.getByText("Not hired")).toHaveCount(0);
		expect(await misfits()).toEqual([]);

		const support = coaches.getByRole("button").last();
		await support.click();
		const card = page.getByRole("dialog", { name: /^Staff card: / });
		await expect(
			card.getByText("Current post: Position coach (Support)"),
		).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(card).toBeHidden();
		await expect(support).toBeFocused();

		await openTeamStaff(page, "Dplus Kia");
		await expect(main.getByText("This team has no staff")).toBeVisible();

		// More people than posts: the page scrolls, and the window does not.
		await openTeamStaff(page, "T1");
		await expect(coaches).toBeAttached();
		await expect(coaches).not.toBeInViewport();
		expect(await windowScroll()).toBe(0);

		// On the Database cards, only the list of teams scrolls.
		await page.getByRole("button", { name: "Database", exact: true }).click();
		await page.getByRole("radio", { name: "Teams" }).check({ force: true });
		await expect(
			page
				.getByRole("listitem", { name: "Gen.G", exact: true })
				.getByRole("button", { name: /^Ryu .*Head coach/ }),
		).toBeVisible();
		expect(await windowScroll()).toBe(0);
	} finally {
		await app.close();
	}
});
