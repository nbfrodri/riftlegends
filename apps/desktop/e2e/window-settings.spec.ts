import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page } from "@playwright/test";
import { expect, launchApp, test } from "./fixtures";

// Plan 32, D1 to D4. Every launch uses its own profile under test-results,
// so the player's own window settings are never read or written.

const readSettings = (profileDir: string) =>
	JSON.parse(readFileSync(join(profileDir, "settings.json"), "utf8"));

const normalBounds = (app: ElectronApplication) =>
	app.evaluate(({ BrowserWindow }) =>
		BrowserWindow.getAllWindows()[0]?.getNormalBounds(),
	);

// Playwright's keyboard goes through the DevTools protocol, which skips
// before-input-event; a native input event reaches main like a real key.
const pressF11 = (app: ElectronApplication) =>
	app.evaluate(({ BrowserWindow }) => {
		const contents = BrowserWindow.getAllWindows()[0]?.webContents;
		contents?.sendInputEvent({ type: "keyDown", keyCode: "F11" });
		contents?.sendInputEvent({ type: "keyUp", keyCode: "F11" });
	});

const titleBar = (page: Page) =>
	page.getByRole("banner").filter({ hasText: "Rift Legends" });

async function openDisplayTab(page: Page) {
	await page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Settings" })
		.click();
	await page.getByRole("tab", { name: "Display" }).click();
}

test("D4: a damaged settings.json does not stop the app from starting", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	mkdirSync(profileDir, { recursive: true });
	writeFileSync(join(profileDir, "settings.json"), "{ damaged");
	const app = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await app.firstWindow();
		await expect(titleBar(page)).toBeVisible();
		await openDisplayTab(page);
		await expect(page.getByRole("radio", { name: "Window" })).toBeChecked();
	} finally {
		await app.close();
	}
});

test("D3: the window reopens with the size and position it had, without drifting", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const first = await launchApp({ playwright }, { profileDir, systemLocale });
	let bounds: Awaited<ReturnType<typeof normalBounds>>;
	try {
		await first.firstWindow();
		// Windows shrinks a new window to its monitor's work area, though never
		// below the 1280×720 minimum, and its CI screen is 1024×768: the bounds
		// must fit, or the second launch cannot give them back.
		await first.evaluate(({ BrowserWindow, screen }) => {
			const area = screen.getPrimaryDisplay().workArea;
			BrowserWindow.getAllWindows()[0]?.setBounds({
				x: area.x + 30,
				y: area.y + 40,
				width: Math.max(1280, Math.min(1300, area.width)),
				height: Math.max(720, Math.min(760, area.height)),
			});
		});
		// A tiling window manager may ignore it: what counts is what it kept.
		bounds = await normalBounds(first);
	} finally {
		await first.close();
	}
	expect(readSettings(profileDir).window).toMatchObject({
		bounds,
		maximized: false,
		fullScreen: false,
	});

	const reopen = async () => {
		const app = await launchApp({ playwright }, { profileDir, systemLocale });
		try {
			await app.firstWindow();
			return await normalBounds(app);
		} finally {
			await app.close();
		}
	};
	const second = await reopen();
	// A window manager may still add its borders or gaps...
	for (const side of ["x", "y", "width", "height"] as const) {
		expect(
			Math.abs((second?.[side] ?? 0) - (bounds?.[side] ?? 0)),
		).toBeLessThanOrEqual(32);
	}
	// ...but not once more on every launch.
	expect(await reopen()).toEqual(second);
});

test("D2: F11 and the Display tab switch full screen, which hides the title bar and is remembered", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const app = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await app.firstWindow();
		// Xvfb has no window manager to grant full screen: a double in main
		// answers like one, so the test checks key, IPC, events and the page.
		await app.evaluate(({ BrowserWindow }) => {
			const window = BrowserWindow.getAllWindows()[0];
			if (!window) throw new Error("No window");
			let fullScreen = false;
			window.isFullScreen = () => fullScreen;
			window.setFullScreen = (flag: boolean) => {
				fullScreen = flag;
				window.emit(flag ? "enter-full-screen" : "leave-full-screen");
			};
		});
		await openDisplayTab(page);
		await expect(page.getByRole("radio", { name: "Window" })).toBeChecked();

		await pressF11(app);
		await expect(titleBar(page)).toHaveCount(0);
		await expect(
			page.getByRole("radio", { name: "Full screen" }),
		).toBeChecked();
		expect(readSettings(profileDir).window.fullScreen).toBe(true);

		await pressF11(app);
		await expect(titleBar(page)).toBeVisible();
		await expect(page.getByRole("radio", { name: "Window" })).toBeChecked();

		await page.getByText("Full screen", { exact: true }).click();
		await expect(titleBar(page)).toHaveCount(0);
	} finally {
		await app.close();
	}
	expect(readSettings(profileDir).window.fullScreen).toBe(true);
});

const zoomFactor = (app: ElectronApplication) =>
	app.evaluate(({ BrowserWindow }) =>
		BrowserWindow.getAllWindows()[0]?.webContents.getZoomFactor(),
	);

test("D1: the interface scale applies at once and after a restart", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const first = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await first.firstWindow();
		await openDisplayTab(page);
		const group = page.getByRole("radiogroup", { name: "Interface scale" });
		await expect(group.getByRole("radio", { name: /^100%/ })).toBeChecked();
		expect(await zoomFactor(first)).toBe(1);

		const area = await first.evaluate(({ BrowserWindow, screen }) => {
			const window = BrowserWindow.getAllWindows()[0];
			if (!window) throw new Error("No window");
			return screen.getDisplayMatching(window.getBounds()).workArea;
		});
		// 125 % needs a 1600×900 work area, which Xvfb may not have.
		const big = group.getByRole("radio", { name: /^125%/ });
		await (area.width >= 1600 && area.height >= 900
			? expect(big).toBeEnabled()
			: expect(big).toBeDisabled());
		// The Windows runner's 1024×720 work area is below even the 90 %
		// minimum (1152×648): every scale is off and the app stays at 100 %
		// (#788), so the change and the restart cannot be tried there.
		const small = group.getByRole("radio", { name: /^90%/ });
		if (area.width < 1152 || area.height < 648) {
			await expect(small).toBeDisabled();
			test.skip(true, "The screen is smaller than the 90 % minimum window");
		}

		await group.getByText("90%", { exact: true }).click();
		await expect(small).toBeChecked();
		await expect.poll(() => zoomFactor(first)).toBe(0.9);
		const [width, height] = (await first.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()[0]?.getMinimumSize(),
		)) ?? [0, 0];
		expect({ width, height }).toEqual({ width: 1152, height: 648 });
	} finally {
		await first.close();
	}
	expect(readSettings(profileDir).zoom).toBe(90);

	const second = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await second.firstWindow();
		await expect.poll(() => zoomFactor(second)).toBe(0.9);
		await openDisplayTab(page);
		await expect(
			page
				.getByRole("radiogroup", { name: "Interface scale" })
				.getByRole("radio", { name: /^90%/ }),
		).toBeChecked();
	} finally {
		await second.close();
	}
});

const pressKeys = (
	app: ElectronApplication,
	keys: readonly { keyCode: string; modifiers?: ("control" | "shift")[] }[],
) =>
	app.evaluate(({ BrowserWindow }, keys) => {
		const contents = BrowserWindow.getAllWindows()[0]?.webContents;
		for (const key of keys) {
			contents?.sendInputEvent({ type: "keyDown", ...key });
			contents?.sendInputEvent({ type: "keyUp", ...key });
		}
	}, keys);

test("#1325: a packaged build ignores reload and browser zoom, and F11 still works", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale, env: { RIFT_E2E_PACKAGED: "1" } },
	);
	try {
		const page = await app.firstWindow();
		await openDisplayTab(page);
		const scales = page.getByRole("radiogroup", { name: "Interface scale" });
		await expect(scales).toBeVisible();
		await page.evaluate(() => {
			Object.assign(window, { riftNotReloaded: true });
		});
		await app.evaluate(({ BrowserWindow }) => {
			const window = BrowserWindow.getAllWindows()[0];
			if (!window) throw new Error("No window");
			let fullScreen = false;
			window.isFullScreen = () => fullScreen;
			window.setFullScreen = (flag: boolean) => {
				fullScreen = flag;
				window.emit(flag ? "enter-full-screen" : "leave-full-screen");
			};
		});

		await pressKeys(app, [
			{ keyCode: "R", modifiers: ["control"] },
			{ keyCode: "R", modifiers: ["control", "shift"] },
			{ keyCode: "F5" },
			{ keyCode: "=", modifiers: ["control"] },
			{ keyCode: "-", modifiers: ["control"] },
			{ keyCode: "0", modifiers: ["control"] },
			// Input events run in order: once F11 shows, the rest were handled.
			{ keyCode: "F11" },
		]);
		await expect(titleBar(page)).toHaveCount(0);
		await expect(scales).toBeVisible();
		expect(await page.evaluate(() => "riftNotReloaded" in window)).toBe(true);
		expect(await zoomFactor(app)).toBe(1);
	} finally {
		await app.close();
	}
});
