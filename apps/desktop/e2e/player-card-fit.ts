import type { Locator } from "@playwright/test";

/** What a card must satisfy at any window size (#1039, #2002). */
export interface CardFit {
	/** Pixels the card would scroll, vertically or horizontally. */
	overflow: number;
	/** Texts that stick out of the card or are cut by their own box. */
	cut: string[];
	/** Names around the wheel that stick out of its drawing. */
	outside: string[];
	/** Names around the wheel that touch one another. */
	touching: string[];
}

export const FITS: CardFit = {
	overflow: 0,
	cut: [],
	outside: [],
	touching: [],
};

/** Measures the open card in the page. */
export const measureCard = (card: Locator): Promise<CardFit> =>
	card.evaluate((root) => {
		const rect = (el: Element) => el.getBoundingClientRect();
		const within = (el: Element, box: DOMRect) => {
			const r = rect(el);
			return (
				r.left >= box.left - 1 &&
				r.right <= box.right + 1 &&
				r.top >= box.top - 1 &&
				r.bottom <= box.bottom + 1
			);
		};
		const says = (el: Element) => el.textContent ?? "";
		const cut = [...root.querySelectorAll("p, span, h2, h3, li, dd, dt")]
			.filter((el) => {
				const { width, height } = rect(el);
				// Nothing to see, or only for the screen reader.
				if (width <= 1 || height <= 1 || el.closest(".sr-only")) return false;
				const clipped =
					getComputedStyle(el).overflowX !== "visible" &&
					el.scrollWidth > el.clientWidth + 1;
				return says(el) !== "" && (clipped || !within(el, rect(root)));
			})
			.map(says);
		const wheel = root.querySelector("svg:has([data-wedge])");
		const names = [...root.querySelectorAll("[data-name] text")];
		const outside = names
			.filter((name) => wheel && !within(name, rect(wheel)))
			.map(says);
		const touching = names.flatMap((name, index) =>
			names.slice(index + 1).flatMap((other) => {
				const [a, b] = [rect(name), rect(other)];
				// The boxes of two lines of text always share their leading.
				const share =
					Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
					Math.min(a.height, b.height) * 0.3;
				return share && a.left < b.right && b.left < a.right
					? [`${says(name)} and ${says(other)}`]
					: [];
			}),
		);
		return {
			overflow: Math.max(
				0,
				root.scrollHeight - root.clientHeight,
				root.scrollWidth - root.clientWidth,
			),
			cut,
			outside,
			touching,
		};
	});

/** Goes round the wheel with the keyboard and measures the card at each stop. */
export async function expectEveryDetailFits(
	card: Locator,
	check: (fit: CardFit, at: string) => void,
) {
	const wheel = card.getByRole("slider");
	const stops = Number(await wheel.getAttribute("max")) + 1;
	await wheel.focus();
	for (let stop = 0; stop < stops; stop++) {
		check(
			await measureCard(card),
			(await wheel.getAttribute("aria-valuetext")) ?? "",
		);
		await wheel.press("ArrowRight");
	}
	await wheel.press("Escape");
}
