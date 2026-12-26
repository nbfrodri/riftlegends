import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import {
	decodePng,
	type RgbaImage,
} from "../../apps/desktop/src/main/assets/png.ts";

// Where the head is in the cut-out photo of a person (#2066), read off its
// alpha silhouette: a head is a shape that widens, narrows at the neck and
// widens again. The app frames every photo with this box. A silhouette that
// does not read as a head answers nothing, never a box that would cut one.

/** The opaque pixels of an image. */
export interface Silhouette {
	readonly width: number;
	readonly height: number;
	/** One byte per pixel, row by row: not 0 where the person is. */
	readonly mask: Uint8Array;
}

/** A stretch of person in a row, `to` excluded. */
interface Run {
	readonly from: number;
	readonly to: number;
}

/** A shape followed down row by row, from its first run. */
interface Shape {
	top: number;
	left: number;
	right: number;
	/** Its run in the last row read. */
	last: Run;
	widest: number;
	/** The narrowest run since the widest one, and its row. */
	narrowest: number;
	neck: number;
	/** The body under a head already found: nothing more to look for in it. */
	body: boolean;
}

type Bounds = Pick<Shape, "top" | "left" | "right"> & { bottom: number };

/** A neck is narrower than the head by this much, and the shoulders wider. */
const NECK = 0.93;
const SHOULDERS = 1.2;
/** From the crown to the neck, in widths of the head with its hair. */
const SHORTEST = 0.8;
const TALLEST = 1.6;
/** Of a head to the height of the photo: under it, a hand or a stray pixel. */
const SMALLEST = 0.15;
/** Another shape this wide next to the head may be a second person. */
const COMPANION = 0.6;
/** The chin can be a little under the narrowest row of a short neck. */
const CHIN = 0.1;

/** Of the width of the head: a row with less has nobody in it. */
const SPECK = 0.5;

const widthOf = ({ from, to }: Run) => to - from;
const touch = (a: Run, b: Run) => a.from < b.to && b.from < a.to;

function runsOf({ width, mask }: Silhouette, y: number): Run[] {
	const runs: Run[] = [];
	const start = y * width;
	let from = -1;
	for (let x = 0; x <= width; x++) {
		const person = x < width && mask[start + x] !== 0;
		if (person && from < 0) from = x;
		if (!person && from >= 0) {
			runs.push({ from, to: x });
			from = -1;
		}
	}
	return runs;
}

const begin = (run: Run, y: number): Shape => ({
	top: y,
	left: run.from,
	right: run.to,
	last: run,
	widest: widthOf(run),
	narrowest: Number.POSITIVE_INFINITY,
	neck: y,
	body: false,
});

/** Whether it already closes under a head: down to its jaw or its neck. */
const narrowed = ({ top, widest, narrowest, neck }: Shape) =>
	narrowest < NECK * widest && neck - top > SHORTEST * widest;

/** The shapes that meet in a run go on as the widest: locks of hair, or an arm. */
function join(shapes: readonly Shape[]): Shape | undefined {
	const [main, ...rest] = [...shapes].sort((a, b) => b.widest - a.widest);
	// Under the jaw nothing that joins is the head: a fist, a collar.
	if (!main || main.body || narrowed(main)) return main;
	for (const { top, left, right } of rest) {
		main.top = Math.min(main.top, top);
		main.left = Math.min(main.left, left);
		main.right = Math.max(main.right, right);
	}
	return main;
}

/** Takes the next run of a shape; answers its head once the shoulders show. */
function follow(shape: Shape, run: Run, y: number): Bounds | undefined {
	const width = widthOf(run);
	shape.last = run;
	if (shape.body) return undefined;
	const { top, left, right, widest, narrowest, neck } = shape;
	const underJaw = narrowed(shape);
	if (underJaw && width > SHOULDERS * narrowest) {
		shape.body = true;
		return neck - top <= TALLEST * widest
			? { top, left, right, bottom: neck }
			: undefined;
	}
	if (width > widest && !underJaw) {
		shape.widest = width;
		shape.narrowest = Number.POSITIVE_INFINITY;
	} else if (width < narrowest) {
		shape.narrowest = width;
		shape.neck = y;
	}
	if (!underJaw) {
		shape.left = Math.min(left, run.from);
		shape.right = Math.max(right, run.to);
	}
	return undefined;
}

/** Every shape of the silhouette with a neck and shoulders under it. */
function headsOf(silhouette: Silhouette): Bounds[] {
	const heads: Bounds[] = [];
	let shapes: Shape[] = [];
	for (let y = 0; y < silhouette.height; y++) {
		const runs = runsOf(silhouette, y);
		// A shape that splits goes on in its widest part.
		const next = new Map<Run, Shape[]>(runs.map((run) => [run, []]));
		for (const shape of shapes) {
			const [widest] = runs
				.filter((run) => touch(run, shape.last))
				.sort((a, b) => widthOf(b) - widthOf(a));
			if (widest) next.get(widest)?.push(shape);
		}
		shapes = [];
		for (const [run, meeting] of next) {
			const shape = join(meeting) ?? begin(run, y);
			const head = follow(shape, run, y);
			if (head) heads.push(head);
			shapes.push(shape);
		}
	}
	return heads;
}

const wide = ({ left, right }: Bounds) => right - left;

/** The row where the person ends; a speck under them is not a person. */
function endOf({ width, height, mask }: Silhouette, head: number): number {
	const filled = (y: number) =>
		mask.subarray(y * width, (y + 1) * width).filter(Boolean).length;
	let end = height;
	while (end > 0 && filled(end - 1) < SPECK * head) end--;
	return end;
}

/** The box of the head, hair included; of two people, the box of both. */
export function headOf(silhouette: Silhouette): PhotoHead | undefined {
	const { width, height } = silhouette;
	const heads = headsOf(silhouette);
	const widest = Math.max(0, ...heads.map(wide));
	if (widest < SMALLEST * height) return undefined;
	const people = heads.filter((head) => wide(head) >= COMPANION * widest);
	const top = Math.min(...people.map((head) => head.top));
	const left = Math.min(...people.map((head) => head.left));
	const right = Math.max(...people.map((head) => head.right));
	const neck = Math.max(...people.map(({ bottom }) => bottom));
	const end = endOf(silhouette, widest);
	const bottom = Math.min(end, Math.round(neck + CHIN * (neck - top)));
	return {
		image: [width, height],
		box: [left, top, right - left, bottom - top],
		end,
	};
}

/** Raise it when the same photo can measure differently: photos are read again. */
export const headVersion = 1;
/** Loose hair is half transparent; a halo or a shadow is fainter. */
const OPAQUE = 64;
/** Pixels a side; today's photos have 788 at most. */
const LARGEST = 2048;

/**
 * The head in the bytes of a PNG with transparency. `undefined` for any other
 * file: `decodePng` refuses, before reserving memory, what is too large or not
 * what its header says.
 */
export function measureHead(bytes: Uint8Array): PhotoHead | undefined {
	let image: RgbaImage;
	try {
		image = decodePng(bytes, LARGEST);
	} catch {
		return undefined;
	}
	const { width, height, data } = image;
	const mask = Uint8Array.from({ length: width * height }, (_, pixel) =>
		Number((data[pixel * 4 + 3] ?? 0) >= OPAQUE),
	);
	return headOf({ width, height, mask });
}
