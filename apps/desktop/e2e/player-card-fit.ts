import { isDeepStrictEqual } from "node:util";
import { expect, type Locator } from "@playwright/test";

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

/**
 * Measures the open card in the page: as it is or, `round` the wheel, at each
 * stop of its slider. In one go, because each trip to the page is slow.
 */
const inPage = async (root: Element, round: boolean) => {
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
	const measure = () => {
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
	};
	const fits = [{ at: "still", fit: measure() }];
	const slider = root.querySelector<HTMLInputElement>('input[type="range"]');
	if (!round || !slider) return fits;
	const setValue = Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		"value",
	)?.set;
	const slide = (value: number) => {
		// React only hears of a value that its own setter did not see.
		setValue?.call(slider, value);
		slider.dispatchEvent(new InputEvent("input", { bubbles: true }));
		return new Promise(requestAnimationFrame);
	};
	slider.focus();
	for (let stop = 0; stop <= Number(slider.max); stop++) {
		// Another test's window can take the focus, which puts the wheel out:
		// light it again until it is what gets measured.
		do {
			if (slider.value === `${stop}`) await slide(stop === 0 ? 1 : 0);
			await slide(stop);
		} while (slider.value !== `${stop}` || !root.querySelector("[data-lit]"));
		fits.push({ at: slider.ariaValueText ?? "", fit: measure() });
	}
	slider.blur();
	return fits;
};

/** Measures the open card. */
export async function measureCard(card: Locator): Promise<CardFit> {
	const [still] = await card.evaluate(inPage, false);
	if (!still) throw new Error("not measured");
	return still.fit;
}

/**
 * What does not fit in the card at some stop of its wheel, by what is lit. The
 * wheel must have more than `stops` of them.
 */
export async function misfits(card: Locator, stops = 20) {
	const fits = await card.evaluate(inPage, true);
	// The wheel must have been there to go round it.
	expect(fits.length).toBeGreaterThan(stops);
	expect(new Set(fits.map(({ at }) => at)).size).toBe(fits.length);
	return fits.filter(({ fit }) => !isDeepStrictEqual(fit, FITS));
}
