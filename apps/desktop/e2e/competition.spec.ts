import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

// Plan 31, E3: «Toda la temporada» never freezes the window. The core plays in
// the utility process and the renderer asks for one day at a time.

async function advanceAndStop(
	start: Locator,
	{
		samples,
		waitForFrame = false,
	}: { samples: number; waitForFrame?: boolean },
) {
	await expect(start).toBeVisible();
	await expect(start).toBeEnabled();
	return start.evaluate(
		(button: HTMLButtonElement, { samples, waitForFrame }) =>
			new Promise<{
				values: number[];
				visible: boolean;
				frameWhileRunning: boolean;
			}>((resolve, reject) => {
				const main = button.closest("main") ?? document.body;
				const values: number[] = [];
				let visible = false;
				let frameWhileRunning = false;
				let frame: number | undefined;
				const cleanup = () => {
					watch.disconnect();
					if (frame !== undefined) cancelAnimationFrame(frame);
				};
				const done = () => {
					cleanup();
					resolve({ values, visible, frameWhileRunning });
				};
				// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
				const check = () => {
					const bar = main.querySelector(
						'[role="progressbar"][aria-label="Season progress"]',
					);
					if (!bar) {
						if (values.length) done();
						return;
					}
					const value = Number(bar.getAttribute("aria-valuenow"));
					if (value !== values.at(-1)) values.push(value);
					if (!visible) {
						const { width, height } = bar.getBoundingClientRect();
						visible =
							width > 0 &&
							height > 0 &&
							getComputedStyle(bar).visibility === "visible";
					}
					if (waitForFrame && frame === undefined) {
						frame = requestAnimationFrame(() => {
							frameWhileRunning = bar.isConnected;
							check();
						});
					}
					if (values.length < samples || (waitForFrame && !frameWhileRunning))
						return;
					const stop = Array.from(
						main.querySelectorAll<HTMLButtonElement>(
							'[aria-label="Advance"] button',
						),
					).find((candidate) => candidate.textContent === "Stop");
					if (!stop) {
						cleanup();
						reject(new Error("Season progress is visible without Stop"));
						return;
					}
					stop.click();
					done();
				};
				// Arm before starting and watch an ancestor that stays mounted when
				// React removes the whole progress subtree.
				const watch = new MutationObserver(check);
				watch.observe(main, {
					childList: true,
					subtree: true,
					attributeFilter: ["aria-valuenow"],
				});
				button.click();
			}),
		{ samples, waitForFrame },
	);
}

for (const [width, height] of [
	[1280, 720],
	[1366, 768],
] as const) {
	test(`the whole season advances day by day while the window responds at ${width}x${height}`, async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width, height });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Sandbox" })
			.click();
		const cards = appWindow.getByRole("list", { name: "Competitions" });
		await expect(
			cards.getByRole("heading", { name: "Rift League" }),
		).toBeVisible();
		// The page fits the window: only the card grid could scroll.
		expect(
			await appWindow
				.getByRole("main")
				.evaluate(
					(el) =>
						el.scrollWidth === el.clientWidth &&
						el.scrollHeight === el.clientHeight,
				),
		).toBe(true);

		const advance = appWindow.getByRole("group", { name: "Advance" });
		const progress = appWindow.getByRole("progressbar", {
			name: "Season progress",
		});
		const playDay = advance.getByRole("button", { name: "Play day" });
		const wholeSeason = advance.getByRole("button", { name: "Whole season" });
		const stop = advance.getByRole("button", { name: "Stop" });
		const over = appWindow.getByText("Season over");

		// Stop is pressed in the same step as the first change of the progress, so
		// the season cannot end first: it stops early and the controls come back.
		const firstRun = await advanceAndStop(wholeSeason, { samples: 2 });
		expect(firstRun.values).toHaveLength(2);
		expect(firstRun.visible).toBe(true);
		await expect(progress).toBeHidden();
		await expect(playDay).toBeEnabled();
		await expect(over).toHaveCount(0);

		// Restart, check two more day changes and a frame while the run is active.
		const { values, visible, frameWhileRunning } = await advanceAndStop(
			wholeSeason,
			{
				samples: 3,
				waitForFrame: true,
			},
		);
		expect(new Set(values).size).toBeGreaterThanOrEqual(3);
		expect([...values].sort((a, b) => a - b)).toEqual(values);
		expect(visible).toBe(true);
		expect(frameWhileRunning).toBe(true);
		await expect(progress).toBeHidden();
		// The run ended by Stop (controls back) or because the season is over.
		await expect(stop).toHaveCount(0);
		if (await over.count()) await expect(playDay).toBeDisabled();
		else await expect(playDay).toBeEnabled();
	});
}
