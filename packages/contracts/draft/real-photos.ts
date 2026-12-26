import { z } from "zod";
import {
	lolesportsProvenance,
	maxPlayerPhotoBytes,
	riotImageFile,
	riotImageMetadata,
} from "./real-logos.ts";

const photoUrl = new RegExp(
	String.raw`^https://(?:static\.lolesports\.com/players|lolstatic-a\.akamaihd\.net/esports-assets/production/player)/${riotImageFile}$`,
	"i",
);

/** Check the raw URL before URL normalization can remove forbidden components. */
export function parseRiotPhotoUrl(value: string): URL | undefined {
	if (
		!photoUrl.test(value) ||
		/%2e|%2f|%5c/i.test(value) ||
		value.trim() !== value
	)
		return undefined;
	return new URL(value);
}

const pixels = z.number().int().nonnegative();

/**
 * Where the head is in a photo (#2066), hair included: the size of the image,
 * the box as x, y, width and height, and the row where the person ends, as
 * some photos go on empty under them; in pixels. The data pipeline
 * measures it on the very bytes of the photo's `sha256`.
 */
export const photoHeadSchema = z
	.strictObject({
		image: z.tuple([pixels.positive(), pixels.positive()]),
		box: z.tuple([pixels, pixels, pixels.positive(), pixels.positive()]),
		end: pixels.positive(),
	})
	.refine(
		({ image, box: [x, y, width, height], end }) =>
			x + width <= image[0] && y + height <= end && end <= image[1],
	);
export type PhotoHead = z.infer<typeof photoHeadSchema>;

export const realPhotoSchema = z.strictObject({
	player: z.string().min(1),
	url: z.string().refine((value) => parseRiotPhotoUrl(value) !== undefined),
	...riotImageMetadata(maxPlayerPhotoBytes),
	/** Missing when the photo could not be measured: the app shows it whole. */
	head: photoHeadSchema.optional(),
});

export const realPhotosSchema = z.strictObject({
	provenance: lolesportsProvenance,
	photos: z
		.array(realPhotoSchema)
		.refine(
			(photos) =>
				new Set(photos.map(({ player }) => player)).size === photos.length,
		),
});

export type RealPhotos = z.infer<typeof realPhotosSchema>;
