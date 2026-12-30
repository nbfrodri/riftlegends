import {
	type PhotoHead,
	photoHeadSchema,
} from "@rift-legends/contracts/real-photos";

// Where the head is travels in the photo's own address (#2066), so a photo is
// never framed with the numbers of another. `xywh` is the region of an image
// in the W3C's Media Fragments; `size` and `end` are ours: the
// image they are read off, and the row where the person ends.

const fragment =
	/#xywh=(\d+),(\d+),(\d+),(\d+)&size=(\d+),(\d+)&end=(\d+)(&background)?$/;

/** `background`: the person is not cut out, and the box is their portrait. */
export const withHead = (
	url: string,
	head: PhotoHead | undefined,
	background = false,
) =>
	head
		? `${url}#xywh=${head.box.join()}&size=${head.image.join()}&end=${head.end}${background ? "&background" : ""}`
		: url;

export const hasBackground = (url: string) =>
	fragment.exec(url)?.[8] !== undefined;

/** The head in a photo's address; `undefined` when nobody measured it. */
export function headIn(url: string): PhotoHead | undefined {
	const numbers = fragment.exec(url)?.slice(1).map(Number);
	return photoHeadSchema.safeParse({
		image: numbers?.slice(4, 6),
		box: numbers?.slice(0, 4),
		end: numbers?.[6],
	}).data;
}
