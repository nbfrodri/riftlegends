import type { PhotoHead } from "@rift-legends/contracts/real-photos";

/**
 * Heads read off the photo by eye, where the silhouette hides the neck
 * (#2066), by the photo's `sha256`: a new photo of the player is measured.
 */
export const correctedHeads: ReadonlyMap<string, PhotoHead> = new Map([
	// Jeskla: the hair narrows by the ears and falls on the shoulders.
	[
		"7ab2dbf5951adafb33c3f9a74009b9d2ceab2bb37673e1c692c49d1b853f636c",
		{ image: [784, 621], box: [240, 42, 330, 370], end: 621 },
	],
	// Zeyzal: the beard covers the neck and the chest.
	[
		"68e56f75988f6cb39888d7a421bc7c6f643e771a0987a25e7ea910018e94000d",
		{ image: [785, 621], box: [205, 0, 362, 408], end: 617 },
	],
]);
