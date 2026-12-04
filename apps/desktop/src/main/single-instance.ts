import type { App, BrowserWindow } from "electron";

/**
 * One copy of the game per profile (plan 28, L5): a second one quits before
 * opening anything, so two processes never write the same career, and the
 * first one comes to the front instead. The lock goes as soon as the game
 * starts quitting, so reopening it at once works (#241). Returns whether this
 * one goes on.
 */
export function holdSingleInstance(
	app: Pick<
		App,
		"requestSingleInstanceLock" | "releaseSingleInstanceLock" | "quit" | "on"
	>,
	window: () =>
		| Pick<BrowserWindow, "isMinimized" | "restore" | "show" | "focus">
		| undefined,
): boolean {
	if (!app.requestSingleInstanceLock()) {
		app.quit();
		return false;
	}
	app.on("before-quit", () => app.releaseSingleInstanceLock());
	app.on("second-instance", () => {
		const open = window();
		if (!open) return;
		if (open.isMinimized()) open.restore();
		open.show();
		open.focus();
	});
	return true;
}
