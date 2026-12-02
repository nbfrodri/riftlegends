import { type Point, seeded } from "./field";

/* The floor the Rift and the hextech grid lie on (#844): map units (0 to 1,
   y down, so 1 is near) seen in perspective. Near is the bottom edge of the
   window; far rows rise and shrink towards a horizon above the window. */

export interface Projected extends Point {
	/** On-screen pixels per map unit at that depth, over the near ones. */
	scale: number;
}

const NEAR = 0.62;
const NEAR_Y = 1.02;
const FAR_Y = 0.36;
const NEAR_WIDTH = 1.3;
const CENTRE = 0.5;
/* The Rift lies on the floor as a diamond: blue base near the bottom centre,
   red base far behind the menu, top and bot lanes reaching the window sides. */
const RIFT = { x: 1.1, y: 1, centre: 0.43 };
const turn = Math.SQRT1_2;

export function floor(width: number, height: number) {
	const k = ((NEAR_Y - FAR_Y) * height) / (1 / NEAR - 1 / (NEAR + 1));
	const horizon = NEAR_Y * height - k / NEAR;
	const kx = NEAR_WIDTH * width * NEAR;
	const project = ({ x, y }: Point): Projected => {
		const depth = Math.max(NEAR + (1 - y), 0.05);
		return {
			x: CENTRE * width + (kx * (x - 0.5)) / depth,
			y: horizon + k / depth,
			scale: NEAR / depth,
		};
	};
	return {
		project,
		/** Projects a point of the Rift map (0 to 1, blue base bottom left). */
		place({ x, y }: Point): Projected {
			const dx = x - 0.5;
			const dy = y - 0.5;
			return project({
				x: 0.5 + (dx + dy) * turn * RIFT.x,
				y: RIFT.centre + (dy - dx) * turn * RIFT.y,
			});
		},
	};
}

export type Floor = ReturnType<typeof floor>;

export interface Edge {
	from: Point;
	to: Point;
}

const HEX = 0.045;
const ROWS = { from: -1.3, to: 1.25 };
const COLUMNS = { from: -2.2, to: 3.2 };

/** Flat-top hexagons over the floor; each hexagon adds three edges, so none repeats. */
export function hexGrid() {
	const edges: Edge[] = [];
	const nodes: Point[] = [];
	const corner = (centre: Point, n: number) => ({
		x: centre.x + HEX * Math.cos((Math.PI / 3) * n),
		y: centre.y + HEX * Math.sin((Math.PI / 3) * n),
	});
	const rowStep = HEX * Math.sqrt(3);
	for (let column = 0; ; column++) {
		const x = COLUMNS.from + column * HEX * 1.5;
		if (x > COLUMNS.to) break;
		const shift = column % 2 === 0 ? 0 : rowStep / 2;
		for (let y = ROWS.from + shift; y < ROWS.to; y += rowStep) {
			const centre = { x, y };
			const corners = [0, 1, 2, 3].map((n) => corner(centre, n));
			for (let n = 0; n < 3; n++) {
				const from = corners[n];
				const to = corners[n + 1];
				if (from && to) edges.push({ from, to });
			}
			if (corners[0]) nodes.push(corners[0]);
		}
	}
	return { edges, nodes };
}

/** A fixed handful of grid corners that light up in turn. */
export function litNodes(nodes: Point[], count: number, seed = 34) {
	const random = seeded(seed);
	const near = nodes.filter(
		(node) => node.y > -0.7 && node.y < 1.1 && node.x > -0.4 && node.x < 1.5,
	);
	return Array.from({ length: Math.min(count, near.length) }, () => ({
		at: near[Math.floor(random() * near.length)] ?? { x: 0, y: 0 },
		phase: random() * Math.PI * 2,
		speed: 0.5 + random() * 0.9,
	}));
}
