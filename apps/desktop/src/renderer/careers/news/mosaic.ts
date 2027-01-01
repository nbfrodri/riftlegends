// Where each story of a week goes, in the order of their weight (#2255): the
// cover and, around it, the rest.

export const COLUMNS = 12;
export const ROWS = 6;

/**
 * How a tile is laid out: its picture beside its text, over it, or over the
 * headline alone, and tall if it has the whole column; or, where many share a
 * column, without a picture and, if they are more still, only its headline.
 */
export type TileShape = "side" | "low" | "tall" | "slim" | "line" | "brief";

interface Place {
	readonly column: { readonly from: number; readonly span: number };
	readonly row: { readonly from: number; readonly span: number };
	readonly shape: "cover" | TileShape;
}

const at = (
	shape: Place["shape"],
	[from, span]: readonly [number, number],
	[top, rows]: readonly [number, number],
): Place => ({
	shape,
	column: { from, span },
	row: { from: top, span: rows },
});

/** `count` tiles over the whole foot of the page. */
const foot = (count: 2 | 3) =>
	Array.from({ length: count }, (_, index) => {
		const span = COLUMNS / count;
		return at("low", [1 + index * span, span], [5, 2]);
	});
const beside = (count: 2 | 3) =>
	Array.from({ length: count }, (_, index) =>
		at("side", [8, 5], [1 + index * 2, 2]),
	);
const FOUR = [1, 3].flatMap((row) =>
	[7, 10].map((column) => at("slim", [column, 3], [row, 2])),
);

const PLACES: readonly (readonly Place[])[] = [
	[at("cover", [1, 12], [1, 6])],
	[at("cover", [1, 8], [1, 6]), at("tall", [9, 4], [1, 6])],
	[
		at("cover", [1, 8], [1, 6]),
		at("low", [9, 4], [1, 3]),
		at("low", [9, 4], [4, 3]),
	],
	[at("cover", [1, 7], [1, 6]), ...beside(3)],
	[at("cover", [1, 7], [1, 4]), ...beside(2), ...foot(2)],
	[at("cover", [1, 7], [1, 4]), ...beside(2), ...foot(3)],
	[at("cover", [1, 6], [1, 4]), ...FOUR, ...foot(2)],
	[at("cover", [1, 6], [1, 4]), ...FOUR, ...foot(3)],
];

/** The places of `count` stories, the first of them the cover's. */
export const placesFor = (count: number): readonly Place[] =>
	PLACES[Math.min(count, PLACES.length) - 1] ?? [];
