import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Hovers `trigger` and gives its open tooltip. The OS pointer cannot take the
 * hover back: `launchApp` makes the window ignore it (#2053).
 */
export async function hoverTooltip(trigger: Locator): Promise<Locator> {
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
	await trigger.hover();
	await expect(tooltip).toBeVisible();
	return tooltip;
}

/**
 * Runs `run` while no element receives the pointer, wherever the last action
 * left it: a button under it was hovered in some captures only (#501), and a
 * chart went back from the week of the keys to the week under it (#1928). Playwright's own clicks need the pointer back afterwards.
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
