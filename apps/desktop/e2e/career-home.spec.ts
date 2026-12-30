import type { Page } from "@playwright/test";
import type { CareerOverview } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";

// Plan 14, #815, with the real core: the career's home fits 1280×720 and
// 1366×768 (I3); «Continuar» stops at the user's series, opens its pre-series
// (#816) and says why it waits (A1); with «Simular» it plays to the final
// stop, which sums up the objectives (A3, A4); there it opens the next
// year's preseason (#1429).

/**
 * No page scroll: nothing between Home's heading and the window scrolls. A box
 * with visible overflow cannot scroll: what overflows it (as the title's
 * glyphs, taller than its `leading-none` line) counts in the box that can.
 */
const fits = (page: Page) =>
	page.getByRole("heading", { name: "Home", level: 1 }).evaluate((heading) => {
		const scrolls = (el: Element) => {
			if (el === document.scrollingElement) return true;
			const { overflowX, overflowY } = getComputedStyle(el);
			return ![overflowX, overflowY].every((o) => o === "visible");
		};
		for (let el = heading.parentElement; el; el = el.parentElement)
			if (
				scrolls(el) &&
				(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
			)
				return false;
		return true;
	});

/** What is drawn past the end of the home's blocks, by its text. */
const spilled = (home: ReturnType<Page["getByRole"]>) =>
	home.locator("section").evaluateAll((sections) =>
		sections.flatMap((section) => {
			const { right, bottom } = section.getBoundingClientRect();
			return [...section.querySelectorAll("*:not(.sr-only, .sr-only *)")]
				.filter((el) => {
					const box = el.getBoundingClientRect();
					return (
						!el.childElementCount &&
						box.width > 0 &&
						(box.right > right + 1 || box.bottom > bottom + 1)
					);
				})
				.map((el) => el.textContent);
		}),
	);

/** Clicks «Continue» and waits until the run is over. */
async function next(sidebar: ReturnType<Page["getByRole"]>) {
	await sidebar.getByRole("button", { name: "Continue" }).click();
	await expect(sidebar.getByRole("button", { name: "Stop" })).toHaveCount(0, {
		timeout: 60_000,
	});
}

test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

test("Home fits, Continue stops at the user's series and, with Simulate, at the end of the season, then opens the next one", async ({
	appWindow,
	electronApp,
}) => {
	await appWindow
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "New" })
		.click();
	await appWindow.getByRole("button", { name: "Next" }).click();
	await appWindow.getByRole("textbox", { name: "Name" }).fill("Home");
	await enterCareer(electronApp, () =>
		appWindow.getByRole("button", { name: "Start" }).click(),
	);
	await expect(
		appWindow.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	const sidebar = appWindow.getByRole("complementary", { name: "Sidebar" });
	const home = appWindow.getByRole("main");
	await expect(home.getByRole("region", { name: "Next series" })).toBeVisible();

	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
		{ width: 1920, height: 1080 },
	]) {
		await appWindow.setViewportSize(size);
		await expect(
			home.getByRole("region", { name: /^Standings/ }).getByRole("row"),
		).not.toHaveCount(0);
		expect(await fits(appWindow)).toBe(true);
		expect(await spilled(home), `${size.width}px`).toEqual([]);
		// The hover of a table's row reaches the edge of its panel (#1491).
		const [table, row] = await home
			.getByRole("region", { name: "Standings" })
			.locator("tbody tr")
			.first()
			.evaluate((el) =>
				[el.closest("table") as Element, el].map(
					(box) => box.getBoundingClientRect().right,
				),
			);
		expect(row).toBeCloseTo(table as number, 0);
	}

	// The season opens with the board's meeting (#817), before any day.
	await next(sidebar);
	const meeting = appWindow.getByRole("dialog", { name: "Board meeting" });
	// With the season's budget and, once asked, the board's answer (plan 30,
	// U2), it fits the smallest window without scrolling.
	const unscrolled = () =>
		meeting.evaluate(
			(el) =>
				el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
		);
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await expect(meeting.getByRole("group", { name: "Wage cap" })).toBeVisible();
	expect(await unscrolled()).toBe(true);
	// Closed without asking, Home has the way back and still fits.
	await meeting.getByRole("button", { name: "Close" }).click();
	const back = home.getByRole("button", { name: "Board meeting" });
	await expect(back).toBeVisible();
	expect(await fits(appWindow)).toBe(true);
	await back.click();
	await meeting.getByRole("button", { name: "Ask for more" }).click();
	await expect(meeting.getByRole("status").locator("p")).toBeFocused();
	await expect(
		meeting.getByRole("button", { name: /^(Granted: |Request denied)/ }),
	).toBeDisabled();
	expect(await unscrolled()).toBe(true);
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	await meeting.getByRole("button", { name: "Close" }).click();
	await expect(back).toHaveCount(0);

	// What the answer left is on Home, which opens Finances (plan 30, U1).
	const finances = home.getByRole("region", { name: "Finances" });
	await expect(finances).toContainText("For transfers");
	const left = await finances
		.getByRole("button")
		.locator("b")
		.first()
		.innerText();
	await finances.getByRole("button").click();
	const contracts = home.getByRole("region", { name: "Contracts" });
	await expect(contracts).toBeVisible();
	await expect(
		home.getByRole("region", { name: "Transfer budget" }),
	).toContainText(`You can spend ${left} on transfers`);
	await expectToFit(appWindow, contracts);
	await sidebar.getByRole("button", { name: "Home" }).click();
	await next(sidebar);
	// Its pre-series opens (#816); closed, Continue says the series waits.
	await appWindow
		.getByRole("dialog")
		.getByRole("button", { name: "Close" })
		.click();
	const waiting = sidebar.getByRole("button", { name: "Continue" });
	await expect(waiting).not.toHaveAttribute("aria-disabled", "true");
	await expect(waiting).toHaveAccessibleDescription(
		/^Your series against .+ is waiting\.$/,
	);
	await expect(home.getByText("Today")).toBeVisible();

	await sidebar.getByRole("button", { name: "Settings" }).click();
	await appWindow.getByRole("tab", { name: "Match" }).click();
	await appWindow
		.getByRole("radiogroup", { name: "When your series comes up" })
		.getByText("Simulate", { exact: true })
		.click();
	await appWindow.getByRole("button", { name: "Back" }).click();

	// A board verdict may stop it before the end (A1), and the last one opens its
	// meeting a moment after the run ends: after each click, wait for the summary
	// or a meeting (never act while one may still open), closing it. Past the
	// final stop, Continue opens the next season.
	const over = home.getByText(/^Season \d+ over$/);
	for (;;) {
		await sidebar.getByRole("button", { name: "Continue" }).click();
		await expect(meeting.or(over).first()).toBeVisible({ timeout: 60_000 });
		if (await over.isVisible()) break;
		await meeting.getByRole("button", { name: "Close" }).click();
	}
	await expect(home.getByText(/^Season \d+ over$/)).toBeVisible();
	await expect(home.getByText(/^Objectives met: \d of \d\.$/)).toBeVisible();
	await expect(
		home
			.getByRole("region", { name: "Latest series", exact: true })
			.getByRole("button"),
	).toHaveCount(5);
	expect(await fits(appWindow)).toBe(true);

	// #1996: at any size, nothing leaves its block.
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
		{ width: 1920, height: 1080 },
	]) {
		await appWindow.setViewportSize(size);
		expect(await fits(appWindow)).toBe(true);
		expect(await spilled(home), `${size.width}px`).toEqual([]);
	}
	await appWindow.setViewportSize({ width: 1280, height: 720 });

	// #1429: Continue opens the next year's preseason, with its board meeting.
	const year = Number(
		/\d+/.exec((await over.textContent()) ?? "")?.[0] ?? Number.NaN,
	);
	// The last verdict's meeting may open a moment after the summary: close
	// it first, since Continue waits for it.
	await expect(async () => {
		if (await meeting.isVisible())
			await meeting.getByRole("button", { name: "Close" }).click();
		await sidebar
			.getByRole("button", { name: "Continue" })
			.click({ timeout: 2_000 });
		await expect(
			meeting.getByRole("heading", {
				name: `Objectives for the ${year + 1} season`,
			}),
		).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: 30_000 });
	await meeting.getByRole("button", { name: "Close" }).click();
	await expect(over).toHaveCount(0);
	await expect(
		home.getByText("You have not played a series yet."),
	).toBeVisible();
	expect(await fits(appWindow)).toBe(true);
});

/** Plays day by day, the user's series too, until `there`. */
async function playUntil(
	game: Awaited<ReturnType<typeof careerSession>>,
	there: () => Promise<boolean>,
) {
	while (!(await there())) {
		const { day } = await game.query<{ day: number | null }>("season.overview");
		if (day === null) throw new Error("the season ended first");
		const facts = await game.send("season.playDay", { day });
		const pending = facts.find((f) => f.type === "competition.seriesPending");
		if (pending)
			await game.send("season.simulateSeries", { series: pending.series });
	}
}

test("the playoff path fits Home and opens the full bracket by keyboard", async ({
	appWindow: page,
	electronApp,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	const menu = page.getByRole("navigation", { name: "Main menu" });
	await expect(menu).toBeVisible();
	const game = await careerSession(electronApp);
	await game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 11,
		name: "Playoffs",
		ironman: false,
	});
	await playUntil(game, async () => {
		const { next } = await game.query<CareerOverview>("career.overview");
		return next?.stage === "playoffs";
	});
	await game.end();
	await page.reload();
	await enterCareer(electronApp, () =>
		menu
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	const home = page.getByRole("main");
	const card = home.getByRole("region", { name: "Playoffs" });
	const match = card.getByRole("button", { name: /Semifinal.*If you win/ });
	await expect(match).toBeVisible();
	expect(await fits(page)).toBe(true);
	expect(await spilled(home)).toEqual([]);
	await match.press("Enter");
	await expect(page.getByRole("group", { name: "Bracket" })).toBeVisible();
});

test("the playoffs without the user's team fit Home and open their bracket", async ({
	appWindow: page,
	electronApp,
}) => {
	const menu = page.getByRole("navigation", { name: "Main menu" });
	await expect(menu).toBeVisible();
	const game = await careerSession(electronApp);
	await game.send("career.create", {
		team: "flintwake",
		content: "fictional",
		seed: 11,
		name: "Out",
		ironman: false,
	});
	await playUntil(game, async () => {
		const { competitions } = await game.query<{
			competitions: { stages: { stage: string; status: string }[] }[];
		}>("season.overview");
		return competitions.some(({ stages }) =>
			stages.some((row) => row.stage === "playoffs" && row.status === "live"),
		);
	});
	const { next } = await game.query<CareerOverview>("career.overview");
	expect(next, "Flintwake is out of the playoffs").toBeNull();
	await game.end();
	await page.reload();
	await enterCareer(electronApp, () =>
		menu
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	const home = page.getByRole("main");
	const event = home.getByRole("region", {
		name: "Now playing, without your team",
	});
	await expect(event.getByText("Your season is over")).toBeVisible();
	const bracket = home.getByRole("region", { name: "Playoffs" });
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await page.setViewportSize(size);
		await expect(bracket.getByRole("listitem")).toHaveCount(3);
		expect(await fits(page)).toBe(true);
		expect(await spilled(home), `${size.width}px`).toEqual([]);
	}
	await event.getByRole("button", { name: /, Playoffs, Bo/ }).press("Enter");
	await expect(page.getByRole("group", { name: "Bracket" })).toBeVisible();
});
