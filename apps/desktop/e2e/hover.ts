import type { ElectronApplication, Locator } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Hovers `trigger` and waits for its tooltip. Under Xvfb the OS pointer sits
 * mid-screen, over the centred window, and Chromium keeps re-applying hover
 * from it at moments no wait can cover: after Playwright's hover it moves the
 * hover away and the tooltip closes or never opens (#780, #828). So the window
 * first moves to just below and right of the pointer, which is then outside
 * it. Playwright drives and captures the renderer, not the X screen, so the
 * part of the window off screen still works and still shows. The hover waits
 * until the page sees the move.
 */
export async function hoverTooltip(app: ElectronApplication, trigger: Locator) {
	await app.evaluate(({ BrowserWindow, screen }) => {
		const { x, y } = screen.getCursorScreenPoint();
		BrowserWindow.getAllWindows()[0]?.setPosition(x + 1, y + 1);
	});
	// On Windows the page learns of the move later, and a hover sent before
	// that is undone when Chromium finds the pointer outside the window. Where
	// the window manager refuses the move, both positions simply stay put.
	await expect
		.poll(async () => {
			const [moved, seen] = await Promise.all([
				app.evaluate(({ BrowserWindow }) =>
					BrowserWindow.getAllWindows()[0]?.getContentBounds(),
				),
				trigger.page().evaluate(() => ({ x: screenX, y: screenY })),
			]);
			return moved?.x === seen.x && moved?.y === seen.y;
		})
		.toBe(true);
	await trigger.hover();
	const tooltip = trigger.page().getByRole("tooltip");
	await expect(tooltip).toBeVisible();
	return tooltip;
}
