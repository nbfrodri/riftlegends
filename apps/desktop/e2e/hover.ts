import type { ElectronApplication, Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Moves the window off the OS pointer, which hovers it on its own under Xvfb.
 * Nowhere else: on Windows the move itself sometimes loses the hover.
 */
export async function awayFromPointer(app: ElectronApplication) {
	if (process.platform !== "linux") return;
	await app.evaluate(({ BrowserWindow, screen }) => {
		const { x, y } = screen.getCursorScreenPoint();
		BrowserWindow.getAllWindows()[0]?.setPosition(x + 1, y + 1);
	});
}

/**
 * Hovers `trigger` and waits for its tooltip. Under Xvfb the OS pointer sits
 * mid-screen, over the centred window, and Chromium keeps re-applying hover
 * from it at moments no wait can cover: after Playwright's hover it moves the
 * hover away and the tooltip closes or never opens (#780, #828). So the window
 * first moves to just below and right of the pointer, which is then outside
 * it. Playwright drives and captures the renderer, not the X screen, so the
 * part of the window off screen still works and still shows. With `ready`,
 * its checks run inside the retry: a tooltip that is visible and then closes
 * is a lost hover, not a wrong text (#961, #1123).
 */
export async function hoverTooltip(
	app: ElectronApplication,
	trigger: Locator,
	ready?: (tooltip: Locator) => Promise<void>,
) {
	await awayFromPointer(app);
	const tooltip = trigger.page().getByRole("tooltip");
	// A trigger that is still being laid out or animated (a bracket card, a
	// radar label) moves from under the pointer and never gets the hover
	// (#961, #1123): wait until it is visible and has not moved for two
	// frames.
	await expect(trigger).toBeVisible();
	await trigger.evaluate(
		(el) =>
			new Promise<void>((resolve) => {
				const key = () => {
					const { x, y, width, height } = el.getBoundingClientRect();
					return `${x},${y},${width},${height}`;
				};
				let last = key();
				let still = 0;
				const frame = () => {
					const now = key();
					still = now === last ? still + 1 : 0;
					last = now;
					if (still >= 2) resolve();
					else requestAnimationFrame(frame);
				};
				requestAnimationFrame(frame);
			}),
	);
	// On Windows the OS pointer can still move the hover away right after
	// Playwright's, and the tooltip closes or never opens (#961). A user just
	// moves the mouse again: so does the test, up to three times, each with
	// the usual wait.
	for (let attempt = 1; ; attempt++) {
		await trigger.hover();
		try {
			await expect(tooltip).toBeVisible();
			await ready?.(tooltip);
			return tooltip;
		} catch (error) {
			if (attempt === 3) throw error;
			await trigger.page().mouse.move(0, 0);
		}
	}
}

/**
 * Runs `run` while no element receives the pointer. Under Xvfb the OS pointer
 * stays mid-screen and Chromium re-applies it at any moment, even after
 * Playwright's own move: a button under that spot was hovered in some captures
 * only (#501), and a chart went back from the week of the keys to the week
 * under it (#1928). Playwright's own clicks need the pointer back afterwards.
 */
export async function withoutPointer<T>(
	page: Page,
	run: () => Promise<T>,
): Promise<T> {
	// A constructed stylesheet: the app's CSP refuses inline <style>.
	await page.evaluate(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(
			"*, *::before, *::after { pointer-events: none !important; }",
		);
		Object.assign(window, { __noPointer: sheet });
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	});
	try {
		return await run();
	} finally {
		await page.evaluate(() => {
			const sheet = (window as unknown as { __noPointer: CSSStyleSheet })
				.__noPointer;
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
				(each) => each !== sheet,
			);
		});
	}
}
