import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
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
	]) {
		await appWindow.setViewportSize(size);
		await expect(
			home.getByRole("region", { name: /^Standings/ }).getByRole("row"),
		).not.toHaveCount(0);
		expect(await fits(appWindow)).toBe(true);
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
		home.getByRole("region", { name: "Latest series" }).getByRole("button"),
	).toHaveCount(5);
	expect(await fits(appWindow)).toBe(true);

	// #1169: a gap between the opponent and the stage lines, and the
	// competition's logo (or the trophy) before its name, at both sizes.
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1920, height: 1080 },
	]) {
		await appWindow.setViewportSize(size);
		const rows = home
			.getByRole("region", { name: "Latest series" })
			.getByRole("button");
		const measured = await rows.evaluateAll((buttons) =>
			buttons.map((button) => {
				const [name, place] = [
					button.querySelector("span.truncate.font-semibold"),
					button.querySelector("span.truncate.text-muted"),
				].map((el) => el?.getBoundingClientRect());
				const logo = button
					.querySelector('span[aria-hidden="true"] :is([role="img"], img)')
					?.getBoundingClientRect();
				return {
					gap: name && place ? place.top - name.bottom : -99,
					logoBeforeText: logo && place ? logo.right <= place.left + 1 : false,
				};
			}),
		);
		for (const { gap, logoBeforeText } of measured) {
			expect(gap, `gap at ${size.width}px`).toBeGreaterThanOrEqual(4);
			expect(logoBeforeText, `logo at ${size.width}px`).toBe(true);
		}
		expect(await fits(appWindow)).toBe(true);
	}

	// #1491: the hover of a row reaches the panel's edge in both lists, and
	// each objective carries a logo (or the trophy).
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	const edges = async (region: string, row: string) =>
		home
			.getByRole("region", { name: region })
			.locator(row)
			.first()
			.evaluate((el) => {
				const panel = el.closest("ol, table");
				return [
					panel ? panel.getBoundingClientRect().right : 0,
					el.getBoundingClientRect().right,
				];
			});
	// #1491: in every row the team crest and the league logo share one centre
	// line and one left edge, across rows.
	const icons = await home
		.getByRole("region", { name: "Latest series" })
		.getByRole("button")
		.evaluateAll((buttons) =>
			buttons.map((button) => {
				const box = (el: Element | null) => {
					const r = el?.getBoundingClientRect();
					return r ? { left: r.left, centre: r.left + r.width / 2 } : null;
				};
				return {
					crest: box(
						button.querySelector(
							"span.flex.min-w-0.items-center.gap-2 > :first-child",
						),
					),
					logo: box(
						button.querySelector(
							'span[aria-hidden="true"] :is([role="img"], img)',
						)?.parentElement ?? null,
					),
				};
			}),
		);
	for (const { crest, logo } of icons) {
		expect(crest).not.toBeNull();
		expect(logo).not.toBeNull();
		expect(Math.abs((crest?.centre ?? 0) - (logo?.centre ?? 99))).toBeLessThan(
			1,
		);
		expect(
			Math.abs((icons[0]?.crest?.left ?? 0) - (crest?.left ?? 99)),
		).toBeLessThan(1);
	}
	const [listRight, rowRight] = await edges("Latest series", "li button");
	expect(rowRight).toBeCloseTo(listRight as number, 0);
	const [tableRight, tableRowRight] = await edges("Standings", "tbody tr");
	expect(tableRowRight).toBeCloseTo(tableRight as number, 0);
	for (const item of await home
		.getByRole("region", { name: "Objectives" })
		.getByRole("listitem")
		.all())
		await expect(
			item.locator('[aria-hidden="true"] :is([role="img"], img)').first(),
		).toBeVisible();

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
