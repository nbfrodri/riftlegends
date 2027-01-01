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
	// tinowns: loose hair at both sides, and over the neck.
	[
		"a949205d20538fa0e9c35ad784a5a2090c46ad0d0df1d2822b93e3a2896bc37b",
		{ image: [785, 621], box: [222, 7, 336, 405], end: 621 },
	],
	// Samux: the hair ends in the ears, which read as a neck.
	[
		"fbbfe69df51ff9fe06429a658e8edd1d369b9022483c62918c22cede1a0d338f",
		{ image: [784, 621], box: [262, 40, 262, 405], end: 621 },
	],
	// Bugi, EMENES and Jensen: the neck is nearly as wide as the head.
	[
		"f06c9618e0c9c74ad4e925bf558741274ba4610b7daf90849a0b4d20f0a25c5a",
		{ image: [784, 621], box: [222, 26, 328, 432], end: 621 },
	],
	[
		"43a8eaaa87d8187271f557d4669efea17bc871504549fa6b910eb70404288b79",
		{ image: [784, 621], box: [220, 28, 350, 424], end: 621 },
	],
	[
		"5d4ce554e716b3acdfeb9ee8b494a7bb3eff2a331945ef3de6441aee84ff2d61",
		{ image: [784, 621], box: [212, 32, 348, 410], end: 621 },
	],
]);
