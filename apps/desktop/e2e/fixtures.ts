import {
	test as base,
	type ElectronApplication,
	type Page,
	type PlaywrightWorkerArgs,
} from "@playwright/test";

import { withLaunchRetry } from "./launch-retry";
import { installTestCache } from "./test-cache";
import { onDisplay, VIRTUAL_DISPLAY } from "./virtual-display";

export { expect } from "@playwright/test";

/**
 * The sound player stays quiet while the window has no focus. Asking the OS to
 * focus the window can fail (Windows refuses to bring a window to the front,
 * #941), so the page is told it has focus through the DevTools protocol.
 */
export async function emulateFocus(page: Page): Promise<void> {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
}

// CI (#849): the Linux runners have no GPU. Under Xvfb Chromium first starts
// a hardware GPU process, which fails and is replaced by a software one. On a
// cold runner that failed start lasts seconds and dies with the first window
// of each worker already open, and once in a while that window stops
// painting. Starting in software gives the same pixels (the visual baselines
// pass) without the failed start. Local runs on the desktop keep the GPU,
// which S1 measures; on the local virtual display (#1129) they start in
// software, as on CI.
const display = process.env[VIRTUAL_DISPLAY];
const gpuArgs =
	process.platform === "linux" && (process.env.CI || display)
		? ["--disable-gpu"]
		: [];
export const baseEnv = display ? onDisplay(process.env, display) : process.env;

/**
 * The OS pointer never reaches the windows of `app`, only Playwright's does.
 * On Windows and under Xvfb it rests over the window, and any event the OS
 * sends for it takes the hover from Playwright: tooltips closed or never
 * opened (#780, #828, #894, #961, #2053). Playwright's input goes straight to
 * the renderer, so it is not ignored.
 */
async function strayProbe(app: ElectronApplication) {
	const { x, y } = await app.evaluate(({ screen }) =>
		screen.getCursorScreenPoint(),
	);
	const watch = ({ x, y }: { x: number; y: number }) => {
		for (const type of ["pointerover", "pointerout", "pointermove"])
			window.addEventListener(
				type,
				(e) => {
					const p = e as PointerEvent;
					if (Math.abs(p.screenX - x) < 1 && Math.abs(p.screenY - y) < 1)
						console.log(
							`STRAY ${Math.round(performance.now())} ${type} ${(p.target as Element).tagName} ${p.screenX},${p.screenY}`,
						);
				},
				{ capture: true },
			);
	};
	const listen = (page: Page) =>
		page.on("console", (m) => {
			if (m.text().startsWith("STRAY")) console.log(m.text());
		});
	app.context().on("page", listen);
	app.context().pages().forEach(listen);
	await app.context().addInitScript(watch, { x, y });
	for (const page of app.context().pages())
		await page.evaluate(watch, { x, y }).catch(() => {});
	console.log(`CURSOR ${x},${y}`);
}

async function ignoreOsPointer(app: ElectronApplication): Promise<void> {
	await app.evaluate(({ app, BrowserWindow }) => {
		for (const window of BrowserWindow.getAllWindows())
			window.setIgnoreMouseEvents(true);
		app.on("browser-window-created", (_event, window) =>
			window.setIgnoreMouseEvents(true),
		);
	});
}

// Chromium's --lang sets app.getLocale() on every platform, so the UI
// language does not depend on the machine running the tests.
export async function launchApp(
	{ playwright }: Pick<PlaywrightWorkerArgs, "playwright">,
	options: {
		profileDir: string;
		systemLocale: string;
		env?: Record<string, string>;
		/** Electron options that go before the app, such as `-r <hook>`. */
		preArgs?: string[];
	},
): Promise<ElectronApplication> {
	const app = await withLaunchRetry(() =>
		playwright._electron.launch({
			args: [
				...(options.preArgs ?? []),
				".",
				`--user-data-dir=${options.profileDir}`,
				`--lang=${options.systemLocale}`,
				...gpuArgs,
			],
			chromiumSandbox: true,
			env: {
				...(Object.fromEntries(
					Object.entries(baseEnv).filter(([, value]) => value !== undefined),
				) as Record<string, string>),
				RIFT_E2E_CONTENT: "fictional",
				// The AI's short fixed pause unless a test asks otherwise (#1010).
				RIFT_E2E_AI_PACE: "fast",
				...options.env,
				RIFT_E2E_OFFLINE: "1",
			},
		}),
	);
	if (!process.env.PROBE_RAW) await ignoreOsPointer(app);
	await strayProbe(app);
	return app;
}

export const test = base.extend<{
	systemLocale: string;
	appEnv: Record<string, string> | undefined;
	seedAssetCache: boolean;
	/** With the seeded cache, an enlarged 1024×1024 minimap (#1310). */
	seedMinimap: boolean;
	electronApp: ElectronApplication;
	appWindow: Page;
}>({
	systemLocale: ["en-US", { option: true }],
	appEnv: [undefined, { option: true }],
	seedAssetCache: [false, { option: true }],
	seedMinimap: [false, { option: true }],
	electronApp: async (
		{ playwright, systemLocale, appEnv, seedAssetCache, seedMinimap },
		use,
		testInfo,
	) => {
		const profileDir = testInfo.outputPath("profile");
		if (seedAssetCache)
			await installTestCache(profileDir, { minimap: seedMinimap });
		const app = await launchApp(
			{ playwright },
			{
				profileDir,
				systemLocale,
				...(appEnv && { env: appEnv }),
			},
		);
		// Keep a trace (screenshots and DOM snapshots) only when a test fails,
		// to diagnose flaky failures in CI (#116).
		await app.context().tracing.start({ screenshots: true, snapshots: true });
		try {
			await use(app);
		} finally {
			const failed = testInfo.status !== testInfo.expectedStatus;
			await app
				.context()
				.tracing.stop(failed ? { path: testInfo.outputPath("trace.zip") } : {});
			await app.close();
		}
	},
	appWindow: async ({ electronApp }, use) => {
		await use(await electronApp.firstWindow());
	},
});
