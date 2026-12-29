import type { CareerRanking } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp, test } from "./fixtures";
import { withoutPointer } from "./hover";

test("closed weeks show world movements that survive reopening", async ({
	playwright,
}, info) => {
	const profileDir = info.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
		);
	const first = await launch();
	let homeMoves = 0;
	try {
		await expect(
			(await first.firstWindow()).getByRole("navigation", {
				name: "Main menu",
			}),
		).toBeVisible();
		const game = await careerSession(first);
		await game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 5,
			name: "Ranking",
			ironman: false,
		});
		const weeks = new Set<number>();
		let moved = false;
		// Which week first changes the order depends on the results.
		while (weeks.size < 2 || !moved) {
			const { day } = await game.query<{ day: number }>("season.overview");
			const facts = await game.send("season.playDay", { day });
			const pending = facts.find(
				(f) => f.type === "competition.seriesPending",
			)?.series;
			if (pending)
				await game.send("season.simulateSeries", { series: pending });
			const { week, rows } = await game.query<CareerRanking>("career.ranking");
			if (week !== null) weeks.add(week);
			homeMoves = rows.filter(
				({ place, team, placeChange: { direction } }) =>
					(place <= 5 || team === "forge") &&
					(direction === "up" || direction === "down"),
			).length;
			moved = rows.some(
				({ placeChange: { direction } }) =>
					direction === "up" || direction === "down",
			);
		}
	} finally {
		await first.close();
	}
	const app = await launch();
	try {
		const page = await app.firstWindow();
		const resume = () =>
			enterCareer(app, () =>
				page
					.getByRole("region", { name: "Career" })
					.getByRole("button", { name: "Continue" })
					.click(),
			);
		await resume();
		const sidebar = page.getByRole("complementary", { name: "Sidebar" });
		const card = page
			.getByRole("button", { name: "World ranking" })
			.locator("..");
		const table = page.getByRole("table", { name: "World ranking" });
		const ranking = sidebar.getByRole("button", { name: "Ranking" });
		await expect(card).toBeVisible();
		await expect(card.getByRole("img", { name: /^(Up|Down) / })).toHaveCount(
			homeMoves,
		);
		const sizes = [
			[1280, 720],
			[1366, 768],
			[1920, 1080],
		] as const;
		for (const [width, height] of sizes) {
			await page.setViewportSize({ width, height });
			await expect(card).toBeInViewport({ ratio: 1 });
		}
		await card.click();
		await expect(ranking).toHaveAttribute("aria-current", "page");
		await expect(
			table.getByRole("img", { name: /^(Up|Down) / }).first(),
		).toBeVisible();
		for (const [width, height] of sizes) {
			await page.setViewportSize({ width, height });
			await expect
				.poll(() =>
					table.evaluate(
						(el) =>
							el.getBoundingClientRect().right <= window.innerWidth &&
							el.scrollWidth <= el.clientWidth,
					),
				)
				.toBe(true);
		}
		const before = await table.ariaSnapshot();
		await sidebar.getByRole("button", { name: "Main menu" }).click();
		await resume();
		await ranking.click();
		await expect.poll(() => table.ariaSnapshot()).toEqual(before);
		// U4: a row opens the club, whose ranking view fits the window.
		await table.locator('tr[data-row-id="forge"]').click();
		await expect(
			page.getByRole("heading", { level: 1, name: "Forge" }),
		).toBeVisible();
		await page.getByRole("radio", { name: "Ranking" }).check({ force: true });
		const chart = page.getByRole("application", { name: "Place by week" });
		const list = page.getByRole("list", { name: "Latest series" });
		for (const [width, height] of sizes) {
			await page.setViewportSize({ width, height });
			await expect(chart).toBeInViewport({ ratio: 1 });
			await expect(list.getByRole("listitem").last()).toBeInViewport({
				ratio: 1,
			});
			await expect
				.poll(() =>
					page
						.getByRole("main")
						.evaluate((el) => el.scrollWidth <= el.clientWidth),
				)
				.toBe(true);
		}
		// The week under the pointer wins over the keys, and the virtual display
		// keeps its pointer over the chart: only the keys may reach it.
		await withoutPointer(page, async () => {
			await page.mouse.move(0, 0);
			await chart.focus();
			const readout = page.getByRole("status");
			await expect(readout).toContainText(/^Place \d+/);
			const firstWeek = await readout.innerText();
			await page.keyboard.press("ArrowRight");
			await expect(readout).toContainText(/^Place \d+/);
			await expect
				.poll(() => readout.innerText())
				.not.toContain(firstWeek.split("\n").at(-1));
			await page.keyboard.press("ArrowLeft");
			await expect.poll(() => readout.innerText()).toBe(firstWeek);
		});
	} finally {
		await app.close();
	}
});
