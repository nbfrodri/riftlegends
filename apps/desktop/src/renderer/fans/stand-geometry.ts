import type { CareerClubFans } from "@rift-legends/contracts";

// The fans of a league as one full stand (plan 30, U1; #2018): each club fills
// its block from aisle to aisle, as wide as its share. Every figure of a tone
// goes in one path, so a stand of hundreds is a dozen elements.

/** From the middle of the stand to each end. */
const HALF = (61 * Math.PI) / 180;

export interface Bowl {
	readonly width: number;
	readonly height: number;
	/** The centre of its rows, under the drawing. */
	readonly centre: readonly [x: number, y: number];
	readonly inner: number;
	readonly outer: number;
	readonly rows: number;
	/** The room of a figure along its row. */
	readonly pitch: number;
	readonly aisle: number;
	/** How large a figure is drawn. */
	readonly scale: number;
}

export const STANDS = {
	big: {
		width: 1038,
		height: 486,
		centre: [519, 618],
		inner: 318,
		outer: 548,
		rows: 11,
		pitch: 17.6,
		aisle: 2,
		scale: 1.44,
	},
	strip: {
		width: 600,
		height: 236,
		centre: [300, 338],
		inner: 236,
		outer: 318,
		rows: 4,
		pitch: 20.5,
		aisle: 3,
		scale: 1.72,
	},
} as const satisfies Record<string, Bowl>;

const HEAD = 2.9;

/** Head and shoulders at `x`, `y`, leaning `lean` radians. */
export function person(x: number, y: number, scale: number, lean = 0) {
	const cos = Math.cos(lean) * scale;
	const sin = Math.sin(lean) * scale;
	const at = (dx: number, dy: number) =>
		`${(x + dx * cos - dy * sin).toFixed(1)} ${(y + dx * sin + dy * cos).toFixed(1)}`;
	const radius = (HEAD * scale).toFixed(2);
	const half = `A${radius} ${radius} 0 1 1 `;
	return [
		`M${at(0, -6.4)}${half}${at(0, -0.6)}${half}${at(0, -6.4)}Z`,
		`M${at(-5.2, 6.2)}C${at(-5.2, 2.6)} ${at(-3.1, 0.6)} ${at(0, 0.6)}`,
		`S${at(5.2, 2.6)} ${at(5.2, 6.2)}Z`,
	].join("");
}

/** A figure alone, around its own centre. */
export const PERSON = person(0, 0, 1);

interface Seat {
	readonly path: string;
	readonly row: number;
	/** How many figures it is from the end of its row. */
	readonly last: number;
}

export type Tone = "mine" | "light" | "dark";

interface Block {
	readonly team: string;
	readonly tone: Tone;
	/** The middle of the block, in radians. */
	readonly angle: number;
	/** Its figures, those of `edge` apart. */
	readonly people: string;
}

export function standOf(
	{
		clubs,
		team,
		change,
	}: {
		clubs: CareerClubFans["clubs"];
		team: string;
		/** What the fans of `team` won or lost in the year, in dollars. */
		change: number;
	},
	{ centre: [cx, cy], inner, outer, rows, pitch, aisle, scale }: Bowl,
): { blocks: Block[]; edge: string | null } {
	// Whoever left still has their seat, drawn empty.
	const gone = Math.max(0, -change);
	const league = clubs.reduce((sum, { fans }) => sum + fans, gone);
	const seat = (radius: number, angle: number) =>
		person(
			cx + radius * Math.sin(angle),
			cy - radius * Math.cos(angle),
			scale,
			angle * 0.6,
		);
	const seatsIn = (from: number, to: number): Seat[] =>
		Array.from({ length: rows }, (_, row) => {
			const radius = outer - (row * (outer - inner)) / (rows - 1);
			// The aisles are as wide in every row; the ends of the stand have none.
			const start = from + (from > -HALF ? aisle / 2 / radius : 0);
			const end = to - (to < HALF - 1e-9 ? aisle / 2 / radius : 0);
			const count = Math.max(1, Math.round(((end - start) * radius) / pitch));
			return Array.from({ length: count }, (_, i) => ({
				path: seat(radius, start + ((i + 0.5) * (end - start)) / count),
				row,
				last: count - 1 - i,
			}));
		}).flat();

	let from = -HALF;
	const sectors = clubs.map((club, index) => {
		const mine = club.team === team;
		const size = ((club.fans + (mine ? gone : 0)) / league) * 2 * HALF;
		const to = from + size;
		const tone: Tone = mine ? "mine" : index % 2 ? "dark" : "light";
		const sector = {
			team: club.team,
			tone,
			angle: (from + to) / 2,
			seats: seatsIn(from, to),
		};
		from = to;
		return sector;
	});
	const all = sectors.reduce((sum, { seats }) => sum + seats.length, 0);
	const moved = change
		? Math.max(1, Math.round((Math.abs(change) / league) * all))
		: 0;
	// Whoever came or left sits together, from the top of the last line.
	const own = sectors.find(({ tone }) => tone === "mine")?.seats ?? [];
	const edge = new Set(
		[...own].sort((a, b) => a.last - b.last || a.row - b.row).slice(0, moved),
	);
	const drawn = (seats: Iterable<Seat>) =>
		Array.from(seats, ({ path }) => path).join("");
	return {
		blocks: sectors.map(({ seats, ...sector }) => ({
			...sector,
			people: drawn(seats.filter((one) => !edge.has(one))),
		})),
		edge: edge.size ? drawn(edge) : null,
	};
}
