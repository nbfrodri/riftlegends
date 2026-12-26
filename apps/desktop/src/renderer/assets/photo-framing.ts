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
const SIDE = 4;

const isCut = ({ image, box }: PhotoHead) => box[1] / image[1] < CUT;

/** Fades out the straight edges a photo leaves in sight; `side`, in percent. */
export function softEdges(measured: PhotoHead, side: number): CSSProperties {
	const sides = `linear-gradient(to right, transparent, black ${side}%, black ${100 - side}%, transparent)`;
	return {
		maskImage: isCut(measured) ? `${FADE}, ${sides}` : sides,
		maskComposite: "intersect",
	};
}

const round = (value: number) => Number(value.toFixed(4));

/**
 * Sizes and places a photo in its slot, in container units, so that the whole
 * head is inside and in the middle and the person reaches the bottom. A narrow
 * slot makes the photo smaller, never the head wider than the slot.
 */
export function framing(measured: PhotoHead): CSSProperties {
	const { image, box, end } = measured;
	// Everything in heights of the photo, which is what gets sized.
	const [x, y, width, height] = box.map((side) => side / image[1]) as [
		number,
		number,
		number,
		number,
	];
	const feet = end / image[1];
	const air = isCut(measured) ? 0 : AIR;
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
		...softEdges(measured, SIDE),
	};
}

/** The drawing of someone without a photo, and where their club goes on it. */
export const DRAWING = {
	width: 340,
	height: 420,
	/** On the chest of a jersey, on the lapel of a suit. */
	crest: {
		player: { x: 128, y: 278, size: 84 },
		staff: { x: 210, y: 300, size: 58 },
	},
};
