import type { Locator } from "@playwright/test";

/** What a player card must satisfy at any window size (#1039, #1044). */
export interface CardFit {
	/** Attribute names (`dt`) that wrap or are cut. */
	brokenNames: string[];
	/** Height of every attribute row, to compare them. */
	rowHeights: number[];
	/** Smallest gap between the radar (labels included) and the stats, px. */
	radarGap: number;
	/** Radar labels that stick out of the radar's own box. */
	labelsOutside: string[];
	/** What shares a row with the "Compare with" control, by what it is. */
	compareRowMates: string[];
	/** Pixels the card scrolls vertically or horizontally. */
	overflow: number;
}

/** Measures the open player card in the page. */
export const measureCard = (card: Locator): Promise<CardFit> =>
	card.evaluate((root) => {
		const rect = (el: Element) => el.getBoundingClientRect();
		const names = [...root.querySelectorAll("dt")];
		const brokenNames = names
			.filter((dt) => {
				const lineHeight = Number.parseFloat(getComputedStyle(dt).lineHeight);
				return (
					rect(dt).height > lineHeight * 1.5 || dt.scrollWidth > dt.clientWidth
				);
			})
			.map((dt) => dt.textContent ?? "");
		const rowHeights = names.map((dt) =>
			Math.round(rect(dt.parentElement ?? dt).height),
		);
		const chart = root.querySelector('[data-slot="radar-chart"]');
		if (!chart) throw new Error("no radar");
		const box = rect(chart);
		const labels = [...root.querySelectorAll('[data-slot="radar-axis"]')];
		const labelsOutside = labels
			.filter((label) => {
				const r = rect(label);
				return (
					r.left < box.left - 0.5 ||
					r.right > box.right + 0.5 ||
					r.top < box.top - 0.5 ||
					r.bottom > box.bottom + 0.5
				);
			})
			.map((label) => label.textContent ?? "");
		const shapes = [chart, ...labels].map(rect);
		const left = Math.min(...shapes.map((r) => r.left));
		const stats = [...root.querySelectorAll("section")].map(rect);
		// The radar sits to the right of the stats: the gap is horizontal
		// unless a stat block is beside it vertically, then it is vertical.
		const gaps = stats.map((s) => {
			const dx = Math.max(
				left - s.right,
				s.left - Math.max(...shapes.map((r) => r.right)),
			);
			const top = Math.min(...shapes.map((r) => r.top));
			const bottom = Math.max(...shapes.map((r) => r.bottom));
			const dy = Math.max(top - s.bottom, s.top - bottom);
			return Math.max(dx, dy);
		});
		// #1076: "Compare with" has its own row; nothing else overlaps its band.
		const compare = root.querySelector('[role="combobox"]');
		if (!compare) throw new Error("no compare control");
		const label = [...root.querySelectorAll("span")].find((el) =>
			/^(Compare with|Comparar con)/.test(el.textContent ?? ""),
		);
		const bandTop = Math.min(
			rect(compare).top,
			label ? rect(label).top : Infinity,
		);
		const bandBottom = Math.max(
			rect(compare).bottom,
			label ? rect(label).bottom : 0,
		);
		const others: [string, Element][] = [
			...[...root.querySelectorAll("section")].map((el): [string, Element] => [
				"stats",
				el,
			]),
			["radar", chart],
			...[
				...root.querySelectorAll(
					'[aria-label="Legend"], [aria-label="Leyenda"]',
				),
			].map((el): [string, Element] => ["legend", el]),
		];
		const compareRowMates = others
			.filter(
				([, el]) => rect(el).bottom > bandTop && rect(el).top < bandBottom,
			)
			.map(([name]) => name);
		return {
			compareRowMates,
			brokenNames,
			rowHeights,
			radarGap: Math.min(...gaps),
			labelsOutside,
			overflow: Math.max(
				root.scrollHeight - root.clientHeight,
				root.scrollWidth - root.clientWidth,
			),
		};
	});
