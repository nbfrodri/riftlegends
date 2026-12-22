import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

const SIZES = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
];

/** Neither the page nor what holds `inside` scrolls. */
const fits = (inside: ReturnType<Page["locator"]>) =>
	inside.evaluate((node) => {
		for (let el = node.parentElement; el; el = el.parentElement) {
			const { overflowX, overflowY } = getComputedStyle(el);
			const scrolls =
				el === document.scrollingElement ||
				![overflowX, overflowY].every((o) => o === "visible");
			if (
				scrolls &&
				(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
			)
				return false;
		}
		return true;
	});

/** Nothing around `inside` scrolls at the smallest window nor at the default. */
export async function expectToFit(
	page: Page,
	inside: ReturnType<Page["locator"]>,
) {
	for (const size of SIZES) {
		await page.setViewportSize(size);
		await expect.poll(() => fits(inside), JSON.stringify(size)).toBe(true);
	}
}
