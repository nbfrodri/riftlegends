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

/** Every button of the bar is inside it, and its big text is whole. */
export const barFits = (page: Page) =>
	page.locator("[data-turn-bar]").evaluate((bar) => {
		const edge = bar.getBoundingClientRect();
		const inside = [...bar.querySelectorAll("[data-slot=button]")].every(
			(button) => {
				const box = button.getBoundingClientRect();
				return (
					box.left >= edge.left &&
					box.right <= edge.right &&
					box.top >= edge.top &&
					box.bottom <= edge.bottom
				);
			},
		);
		const text = bar.querySelector(
			"h2, [role=status], [data-rejection]",
		) as HTMLElement;
		return inside && text.scrollWidth <= text.clientWidth;
	});
