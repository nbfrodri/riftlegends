import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * #2229: on «Lado y orden», what each decision and each option shows sits in
 * the middle of its panel and inside it. What is absolutely placed (the check
 * mark, the hidden radio) takes no part.
 */
export async function expectSideCentred(page: Page, size: string) {
	const panels = page.locator(
		'main ol[aria-label="Decisiones"] > li, main [role="radiogroup"] label',
	);
	const off = await panels.evaluateAll((nodes) =>
		nodes.flatMap((panel) => {
			const box = panel.getBoundingClientRect();
			// A panel taller than its row would slide under what comes next.
			const row = panel.parentElement?.getBoundingClientRect().bottom;
			const spills =
				box.bottom > (row ?? box.bottom) + 1
					? [{ text: panel.textContent, off: 0, inside: false }]
					: [];
			return spills.concat(
				[...panel.children].flatMap((child) => {
					if (getComputedStyle(child).position === "absolute") return [];
					const range = document.createRange();
					range.selectNodeContents(child);
					const drawn = range.getBoundingClientRect();
					// A box with nothing to draw, like the empty pressure of a plain map.
					if (!drawn.width && !drawn.height) return [];
					const centre = Math.abs(
						drawn.left + drawn.right - box.left - box.right,
					);
					const inside =
						drawn.top >= box.top - 1 && drawn.bottom <= box.bottom + 1;
					return centre <= 4 && inside
						? []
						: [{ text: child.textContent, off: centre / 2, inside }];
				}),
			);
		}),
	);
	expect(await panels.count(), size).toBeGreaterThanOrEqual(2);
	expect(off, size).toEqual([]);
	// Both decisions say the same things at the same height, whatever one adds.
	const [first, second] = await page
		.locator('main ol[aria-label="Decisiones"] > li')
		.evaluateAll((nodes) =>
			nodes.map((node) =>
				// The label, the crest and the decision.
				[...node.children]
					.slice(0, 3)
					.map((child) => child.getBoundingClientRect().top),
			),
		);
	for (const [row, top] of (first ?? []).entries())
		expect(
			Math.abs(top - (second?.[row] ?? 0)),
			`${size} row ${row}`,
		).toBeLessThanOrEqual(1);
	// What weighs on a team stays inside the series panel's padding.
	const spilled = await page
		.getByRole("region", { name: "Serie", exact: true })
		.evaluate((panel) => {
			const box = panel.getBoundingClientRect();
			const style = getComputedStyle(panel);
			const bottom = box.bottom - Number.parseFloat(style.paddingBottom);
			return [...panel.querySelectorAll("[data-pressure] *")].filter((node) => {
				const drawn = node.getBoundingClientRect();
				return (
					drawn.bottom > bottom + 1 ||
					drawn.left < box.left - 1 ||
					drawn.right > box.right + 1
				);
			}).length;
		});
	expect(spilled, size).toBe(0);
}
