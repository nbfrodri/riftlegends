import type { ElectronApplication, Locator } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Hovers `trigger` and waits for its tooltip. Under Xvfb the OS pointer sits
 * mid-screen, over the centred window, and Chromium keeps re-applying hover
 * from it at moments no wait can cover: after Playwright's hover it moves the
 * hover away and the tooltip closes or never opens (#780, #828). So the window
 * first moves to just below and right of the pointer, which is then outside
 * it. Playwright drives and captures the renderer, not the X screen, so the
 * part of the window off screen still works and still shows.
 */
export async function hoverTooltip(app: ElectronApplication, trigger: Locator) {
	// Only Xvfb needs it: on Windows the move itself sometimes loses the hover.
	if (process.platform === "linux") {
		await app.evaluate(({ BrowserWindow, screen }) => {
			const { x, y } = screen.getCursorScreenPoint();
			BrowserWindow.getAllWindows()[0]?.setPosition(x + 1, y + 1);
		});
	}
	await trigger.hover();
	const tooltip = trigger.page().getByRole("tooltip");
	await expect(tooltip).toBeVisible();
	return tooltip;
}
