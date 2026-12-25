import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import type { CSSProperties } from "react";

// How the photo of a person fills its slot (#2066), whatever the slot's shape.
// This is the only place that decides it: no screen crops by itself.

/** Of the head, hair included, to the slot. */
const HEAD_HEIGHT = 0.6;
const HEAD_WIDTH = 0.96;
/** The head's height to the slot's width, so that faces are even in a narrow one. */
const HEAD_TALL = 1.15;
/** Air over the hair, of the slot's height. */
const AIR = 0.05;
/** Hair this close to the top of the photo is already cut in it. */
const CUT = 0.004;
/** Hides that straight edge where a narrow slot leaves it in sight. */
const FADE = "linear-gradient(transparent, black 5%)";
/** The same for the shoulders, which every photo cuts, in a wide slot. */
const SIDES =
	"linear-gradient(to right, transparent, black 4%, black 96%, transparent)";

const round = (value: number) => Number(value.toFixed(4));

/**
 * Sizes and places a photo in its slot, in container units, so that the whole
 * head is inside and in the middle and the person reaches the bottom. A narrow
 * slot makes the photo smaller, never the head wider than the slot.
 */
export function framing({ image, box, end }: PhotoHead): CSSProperties {
	// Everything in heights of the photo, which is what gets sized.
	const [x, y, width, height] = box.map((side) => side / image[1]) as [
		number,
		number,
		number,
		number,
	];
	const feet = end / image[1];
	const cut = y < CUT;
	const air = cut ? 0 : AIR;
	/** The photo's height by the slot's height: a head's size, or more to reach the bottom. */
	const tall = Math.max(HEAD_HEIGHT / height, (1 - air) / (feet - y));
	/** And by its width: as much as the head fits, wide hair included. */
	const wide = Math.min(HEAD_TALL / height, HEAD_WIDTH / width);
	/** Where the photo goes on, the last row of the person is a faint one. */
	const faint = end < image[1] ? " - 1px" : "";
	const size = (part: number) =>
		`min(${round(part * tall * 100)}cqh, ${round(part * wide * 100)}cqw)`;
	return {
		height: size(1),
		left: `calc(50cqw - ${size(x + width / 2)})`,
		// Under the slot's edge what does not fit of the person; never over it.
		bottom: `calc(min(0px, ${round((1 - air) * 100)}cqh - ${size(feet - y)}) - ${size(1 - feet)}${faint})`,
		maskImage: cut ? `${FADE}, ${SIDES}` : SIDES,
		maskComposite: "intersect",
	};
}

/** The size of the drawing of someone without a photo, and of its head. */
export const DRAWING = { width: 340, height: 420, head: 124 };

/**
 * The same for the drawing: it covers the slot from its top, and in a narrow
 * one it gets smaller, from the bottom, so that its head fits.
 */
export function drawingFrame(): CSSProperties {
	const { width, height, head } = DRAWING;
	const covering = `${round((100 * width) / height)}cqh`;
	const fitting = `${round((100 * HEAD_WIDTH * width) / head)}cqw`;
	const wide = (ratio: number) =>
		`calc(${round(ratio)} * max(100cqw, min(${covering}, ${fitting})))`;
	return {
		width: wide(1),
		height: wide(height / width),
		left: `calc(50cqw - ${wide(0.5)})`,
		bottom: `min(0px, 100cqh - ${wide(height / width)})`,
	};
}
