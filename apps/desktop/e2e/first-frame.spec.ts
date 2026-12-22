import { mkdir, readFile, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isWayland } from "../src/main/window";
import { baseEnv, expect, launchApp, test } from "./fixtures";
import { installTestCache } from "./test-cache";

// #933: Electron paints a window white until its page paints, and the page was
// empty until React mounted. Two scripts watch the start from the inside:
// a main-process hook loaded with `-r` before the app, and a preload of the
// session that samples every frame of the page from its first one.

/** Records how the window opens and the first frame it shows. */
const mainHook = `
const { app, ipcMain, net, protocol, session } = require("electron");
const { writeFileSync } = require("node:fs");
const record = (globalThis.firstFrame = {});
// #1203: the HTML parser can stop right after <body> (on a busy CI runner),
// and the page then paints frames before the loading screen is parsed. To
// test that case every time, index.html stops there until the page has
// sampled a frame.
const sampled = new Promise((resolve) =>
	ipcMain.once("first-frame-sampled", resolve),
);
const heldAfterBody = async (request) => {
	const original = await net.fetch(request, { bypassCustomProtocolHandlers: true });
	const html = await original.text();
	const at = html.indexOf("<body>") + "<body>".length;
	const encoder = new TextEncoder();
	const body = new ReadableStream({
		async start(controller) {
			controller.enqueue(encoder.encode(html.slice(0, at)));
			await sampled;
			controller.enqueue(encoder.encode(html.slice(at)));
			controller.close();
		},
	});
	return new Response(body, {
		headers: { "content-type": "text/html; charset=utf-8" },
	});
};
app.whenReady().then(() => {
	session.defaultSession.registerPreloadScript({
		type: "frame",
		filePath: process.env.RIFT_E2E_FRAMES_PRELOAD,
	});
	protocol.handle("file", (request) => {
		if (!new URL(request.url).pathname.endsWith("/renderer/index.html"))
			return net.fetch(request, { bypassCustomProtocolHandlers: true });
		protocol.unhandle("file");
		return heldAfterBody(request);
	});
});
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const near = (bitmap, at, [r, g, b]) =>
	Math.abs(bitmap[at + 2] - r) <= 2 &&
	Math.abs(bitmap[at + 1] - g) <= 2 &&
	Math.abs(bitmap[at] - b) <= 2;
app.on("browser-window-created", (_event, window) => {
	// What the window shows until its page paints.
	setImmediate(() => {
		record.background = window.getBackgroundColor();
	});
	window.once("ready-to-show", () => {
		record.ready = true;
	});
	window.once("show", () => {
		record.paintedBeforeShow = record.ready === true;
	});
	// The first frame the page paints. A hidden window can give no capture (it
	// comes back empty or fails, and on Windows it may never settle), so it is
	// taken once the window is shown: the loading screen stays up until released.
	const firstFrame = async () => {
		while (true) {
			try {
				const image = await window.webContents.capturePage();
				if (!image.isEmpty()) return image;
			} catch {
				// Not capturable yet: ask again on the next turn.
			}
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	};
	const captured = new Promise((resolve) => {
		if (window.isVisible()) resolve();
		else window.once("show", resolve);
	});
	window.webContents.once("dom-ready", async () => {
		await captured;
		const image = await firstFrame();
		writeFileSync(process.env.RIFT_E2E_FIRST_FRAME, image.toPNG());
		const bitmap = image.toBitmap();
		const canvas = rgb(process.env.RIFT_E2E_CANVAS);
		const panel = rgb(process.env.RIFT_E2E_PANEL);
		const count = { white: 0, canvas: 0, panel: 0 };
		for (let at = 0; at < bitmap.length; at += 4) {
			if (bitmap[at] > 240 && bitmap[at + 1] > 240 && bitmap[at + 2] > 240)
				count.white++;
			if (near(bitmap, at, canvas)) count.canvas++;
			if (near(bitmap, at, panel)) count.panel++;
		}
		const pixels = bitmap.length / 4;
		record.painted = {
			white: count.white / pixels,
			canvas: count.canvas / pixels,
			panel: count.panel / pixels,
		};
	});
});
`;

/**
 * Samples what each frame of the page shows, until the menu. Until the parser
 * puts the first element in the body, a frame shows only the canvas colour of
 * the page, as the window does before it (checked apart), so sampling starts
 * there: with the loading screen first in the body, that frame shows it.
 */
const framesPreload = `
const { contextBridge, ipcRenderer } = require("electron");
const frames = [];
contextBridge.exposeInMainWorld("startupFrames", () => frames.slice());
const shown = (element) =>
	!!element &&
	element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const sample = () => {
	if (document.body?.firstElementChild) {
		if (shown(document.querySelector("nav"))) return frames.push("menu");
		const loading = [
			document.getElementById("startup-splash"),
			...document.querySelectorAll(".startup-screen"),
		].some(shown);
		frames.push(loading ? "loading" : "empty");
	}
	ipcRenderer.send("first-frame-sampled");
	requestAnimationFrame(sample);
};
requestAnimationFrame(sample);
`;

const token = (css: string, name: string) => {
	const value = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(
		css,
	)?.[1];
	if (!value) throw new Error(`No --color-${name} token`);
	return value;
};

test("the window opens dark on the loading screen and keeps it until the menu", async ({
	playwright,
}, testInfo) => {
	const tokens = await readFile(
		join(testInfo.project.testDir, "../../../packages/ui-kit/tokens.css"),
		"utf8",
	);
	const hook = testInfo.outputPath("first-frame-hook.cjs");
	const preload = testInfo.outputPath("first-frame-preload.cjs");
	await mkdir(testInfo.outputPath(), { recursive: true });
	await writeFile(hook, mainHook);
	await writeFile(preload, framesPreload);
	// Real content with the cache writer locked: the loading screen stays up
	// until the test releases it (as in startup-fixtures).
	const profile = testInfo.outputPath("profile");
	const lock = join(
		profile,
		"assets",
		`sync-${process.pid}-00000000-0000-4000-8000-000000000000`,
	);
	await mkdir(lock, { recursive: true });
	const app = await launchApp(
		{ playwright },
		{
			profileDir: profile,
			systemLocale: "en-US",
			preArgs: ["-r", hook],
			env: {
				RIFT_E2E_CONTENT: "real",
				RIFT_E2E_FRAMES_PRELOAD: preload,
				RIFT_E2E_FIRST_FRAME: testInfo.outputPath("first-frame.png"),
				RIFT_E2E_CANVAS: token(tokens, "canvas"),
				RIFT_E2E_PANEL: token(tokens, "panel"),
			},
		},
	);
	try {
		const page = await app.firstWindow();
		const record = () =>
			app.evaluate(
				() =>
					(
						globalThis as unknown as {
							firstFrame: {
								background?: string;
								paintedBeforeShow?: boolean;
								painted?: { white: number; canvas: number; panel: number };
							};
						}
					).firstFrame,
			);
		await expect.poll(async () => (await record()).painted).toBeDefined();
		const { background, painted, paintedBeforeShow } = await record();
		// Until the page paints, the window shows the canvas colour, not white.
		expect.soft(background?.toLowerCase()).toBe(token(tokens, "canvas"));
		// Off Wayland it only shows once the page has painted.
		if (!isWayland(process.platform, baseEnv))
			expect.soft(paintedBeforeShow).toBe(true);
		// The first frame painted is the loading screen, with its card.
		expect.soft(painted?.white).toBeLessThan(0.01);
		expect.soft(painted?.canvas).toBeGreaterThan(0.5);
		expect.soft(painted?.panel).toBeGreaterThan(0.03);

		await installTestCache(profile);
		await rmdir(lock);
		await page
			.getByRole("button", { name: "Continue" })
			.click({ timeout: 15000 });
		await expect(
			page.getByRole("navigation", { name: "Main menu" }),
		).toBeVisible({ timeout: 15000 });
		const frames = await page.evaluate(() =>
			(window as unknown as { startupFrames: () => string[] }).startupFrames(),
		);
		expect(frames[0]).toBe("loading");
		expect(frames.at(-1)).toBe("menu");
		expect(frames.filter((frame) => frame === "empty")).toEqual([]);
	} finally {
		await app.close();
	}
});
