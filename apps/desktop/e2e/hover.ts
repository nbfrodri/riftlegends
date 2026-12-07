import type { ElectronApplication, Locator } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Hovers `trigger` and waits for its tooltip. Under Xvfb the OS pointer sits
 * mid-screen, over the centred window, and Chromium keeps re-applying hover
 * from it at moments no wait can cover: after Playwright's hover it moves the
 * hover away and the tooltip closes or never opens (#780, #828). So the window
 * first moves to just below and right of the pointer, which is then outside
 * it. Playwright drives and captures the renderer, not the X screen, so the
 * part of the window off screen still works and still shows. With `text`,
 * the tooltip must also show it before it counts as open: a tooltip that is
 * visible and then closes is a lost hover, not a wrong text (#961).
 */
export async function hoverTooltip(
	app: ElectronApplication,
	trigger: Locator,
	text?: string,
) {
	// Only Xvfb needs it: on Windows the move itself sometimes loses the hover.
	if (process.platform === "linux") {
		await app.evaluate(({ BrowserWindow, screen }) => {
			const { x, y } = screen.getCursorScreenPoint();
			BrowserWindow.getAllWindows()[0]?.setPosition(x + 1, y + 1);
		});
	}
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
			if (text !== undefined) await expect(tooltip).toContainText(text);
			return tooltip;
		} catch (error) {
			if (attempt === 3) throw error;
			await trigger.page().mouse.move(0, 0);
		}
	}
}
