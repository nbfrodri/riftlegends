import { expect, test } from "vitest";
import { COLUMNS, placesFor, ROWS } from "../src/renderer/careers/news/mosaic";

// Where the stories of a week go (plan 22; #2255): however many there are,
// from 1 to 8, they fill the page and none is over another.

test.each([1, 2, 3, 4, 5, 6, 7, 8])("%i stories fill the page", (count) => {
	const places = placesFor(count);
	expect(places).toHaveLength(count);
	const cells = places.flatMap(({ column, row }) =>
		Array.from({ length: column.span * row.span }, (_, at) => {
			const x = column.from + (at % column.span);
			const y = row.from + Math.floor(at / column.span);
			expect(x).toBeLessThanOrEqual(COLUMNS);
			expect(y).toBeLessThanOrEqual(ROWS);
			return `${x}-${y}`;
		}),
	);
	expect(new Set(cells).size).toBe(cells.length);
	expect(cells).toHaveLength(COLUMNS * ROWS);
	// The main one is the largest.
	const [cover = 0, ...others] = places.map(
		({ column, row }) => column.span * row.span,
	);
	expect(Math.max(0, ...others)).toBeLessThan(cover);
});
