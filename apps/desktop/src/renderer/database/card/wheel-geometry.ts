// Where each thing of the wheel goes (#2002), in the units of its viewBox and
// around its centre. An angle of 0 is the top and it grows clockwise.

export const HUB = 46;
export const RIM = 178;
export const RING = { inner: 183, outer: 207 } as const;
/** Nothing of a name comes closer than this to the centre. */
export const LABEL_RADIUS = 214;

const START = HUB + 4;
/** Between two groups. */
const GAP = 0.05;
/** The shortest a wedge gets: a bad value has to be seen too. */
const STUB = 5;

interface Arc {
	readonly from: number;
	readonly to: number;
	readonly mid: number;
}
export interface GroupArc extends Arc {
	readonly wedges: readonly Arc[];
}

const arc = (from: number, to: number): Arc => ({
	from,
	to,
	mid: (from + to) / 2,
});

/** The turn shared among the groups, by how many wedges each has. */
export function spread(sizes: readonly number[]): GroupArc[] {
	const count = sizes.reduce((sum, size) => sum + size, 0);
	const step = (2 * Math.PI - GAP * sizes.length) / count;
	let from = (-(sizes[0] ?? 0) * step) / 2;
	return sizes.map((size) => {
		const start = from;
		const end = start + size * step;
		from = end + GAP;
		return {
			...arc(start, end),
			wedges: Array.from({ length: size }, (_, index) =>
				arc(start + index * step, start + (index + 1) * step),
			),
		};
	});
}

/** How far from the centre a value from `floor` to 100 gets. */
export const reach = (value: number, floor: number) =>
	START + Math.max(STUB, ((RIM - START) * (value - floor)) / (100 - floor));

const point = (radius: number, angle: number) =>
	`${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;

/** Moves something to that place, for a `transform`. */
export const translate = (radius: number, angle: number) =>
	`translate(${point(radius, angle)})`;

/** A slice of ring, `trim` radians narrower on each side. */
export function slicePath(
	{ from, to }: Arc,
	outer: number,
	{ inner = START, trim = 0 } = {},
) {
	const [a, b] = [from + trim, to - trim];
	return `M${point(inner, a)}L${point(outer, a)}A${outer} ${outer} 0 0 1 ${point(outer, b)}L${point(inner, b)}A${inner} ${inner} 0 0 0 ${point(inner, a)}Z`;
}

/** An arc at `radius`, to stroke or to write along. */
export const arcPath = ({ from, to }: Arc, radius: number, trim = 0) =>
	`M${point(radius, from + trim)}A${radius} ${radius} 0 0 1 ${point(radius, to - trim)}`;

/** The line a group's name is written on, never upside down. */
export function ringTextPath(group: Arc) {
	if (Math.cos(group.mid) >= -0.2) return arcPath(group, 190);
	return `M${point(200, group.to)}A200 200 0 0 0 ${point(200, group.from)}`;
}

/** From the ring to the name. */
export const leaderPath = ({
	mid,
	x,
	y,
}: {
	mid: number;
	x: number;
	y: number;
}) => `M${point(RING.outer + 1, mid)}L${x} ${y}`;

export type Placed<T> = T & {
	readonly x: number;
	readonly y: number;
	readonly right: boolean;
};

/**
 * Each name beside its wedge, `line` apart from its neighbours, outside the
 * ring and no further up or down than `end`.
 */
export function placeLabels<T extends { readonly mid: number }>(
	spots: readonly T[],
	line: number,
	end: number,
): Placed<T>[] {
	return [true, false].flatMap((right) => {
		const side = spots
			.filter(({ mid }) => Math.sin(mid) >= 0 === right)
			.sort((a, b) => Math.cos(b.mid) - Math.cos(a.mid));
		const heights = apart(
			side.map(({ mid }) => -(LABEL_RADIUS + 12) * Math.cos(mid)),
			line,
			end,
		);
		return side.map((spot, index) => {
			const y = heights[index] ?? 0;
			return { ...spot, right, y, x: (right ? 1 : -1) * edgeAt(y, line) };
		});
	});
}

/**
 * Heights in order, `line` apart. The top half is pushed down and the bottom
 * half up, so both ends stay by their wedges.
 */
function apart(wanted: readonly number[], line: number, end: number) {
	const down = wanted.map((y) => Math.max(-end, Math.min(end, y)));
	push(down, 1, (y, before) => (y < 0 ? Math.max(y, before + line) : y));
	push(down, -1, (y, after) => Math.min(y, after - line));
	if (down[0] !== undefined) down[0] = Math.max(down[0], -end);
	push(down, 1, (y, before) => Math.max(y, before + line));
	return down;
}

function push(
	heights: number[],
	step: 1 | -1,
	move: (y: number, neighbour: number) => number,
) {
	const first = step === 1 ? 1 : heights.length - 2;
	for (let index = first; heights[index] !== undefined; index += step)
		heights[index] = move(
			heights[index] as number,
			heights[index - step] as number,
		);
}

/** Where a line of text at height `y` clears the ring. */
function edgeAt(y: number, line: number) {
	const near = Math.max(Math.abs(y) - line / 2, 0);
	return Math.max(Math.sqrt(Math.max(LABEL_RADIUS ** 2 - near ** 2, 0)), 6);
}

interface Pair {
	readonly value: number | null;
	readonly other?: number | null | undefined;
}

/** The `count` things two people differ most in, the widest gap first. */
export function widest<T extends Pair>(items: readonly T[], count: number) {
	const gap = ({ value, other }: Pair) =>
		value === null || other == null ? 0 : Math.abs(value - other);
	return items
		.filter((item) => gap(item) > 0)
		.sort((a, b) => gap(b) - gap(a))
		.slice(0, count);
}
