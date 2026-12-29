import type { Page } from "@playwright/test";

export const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
	{ width: 2560, height: 1440 },
];

/** Where the board's parts are, and that nothing scrolls. */
export const layout = (page: Page) =>
	page.evaluate(() => {
		const main = document.querySelector("main") as HTMLElement;
		const box = (selector: string) => {
			const { x, y, width, height } = (
				document.querySelector(selector) as HTMLElement
			).getBoundingClientRect();
			return [x, y, width, height].map(Math.round);
		};
		return {
			page: document.documentElement.scrollHeight - innerHeight,
			main: main.scrollHeight - main.clientHeight,
			blue: box("[data-card-side=blue]"),
			red: box("[data-card-side=red]"),
			bar: box("[data-turn-bar]"),
		};
	});
