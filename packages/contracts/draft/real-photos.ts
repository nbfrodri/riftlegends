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

const commonsPhotoUrl =
	/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([A-Za-z0-9_.,%()'!-]{1,240}\.jpe?g)\/\d{3,4}px-\1$/i;

/** A reduced photo of Wikimedia Commons; the percent-encoding is its own. */
export const parseCommonsPhotoUrl = (value: string): URL | undefined =>
	commonsPhotoUrl.test(value) && !/%2e|%2f|%5c/i.test(value)
		? new URL(value)
		: undefined;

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

const urlOf = (parse: (value: string) => URL | undefined) =>
	z.string().refine((value) => parse(value) !== undefined);

/** `photos.json` is written in this order. */
export const realPhotoSchema = z.strictObject({
	player: z.string().min(1),
	url: urlOf(parseRiotPhotoUrl),
	...riotImageMetadata(maxPlayerPhotoBytes),
	/** Missing when the photo could not be measured: the app shows it whole. */
	head: photoHeadSchema.optional(),
});

/** Who took a photo and under which licence: it is shown in the credits. */
const photoCredit = z.strictObject({
	author: z.string().min(1).max(200),
	licence: z.string().regex(/^CC BY(?:-SA)? \d\.\d$/),
	licenceUrl: z
		.string()
		.regex(/^https:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\/\d\.\d\/$/),
	page: z
		.string()
		.regex(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s?#]+$/),
});

/**
 * A photo of Wikimedia Commons (#2220), with its background: the box is the
 * portrait to show, chosen by eye, and not the bare head.
 */
export const commonsPhotoSchema = realPhotoSchema.extend({
	/** As they are called in the credits. */
	name: z.string().min(1),
	url: urlOf(parseCommonsPhotoUrl),
	head: photoHeadSchema,
	credit: photoCredit,
});
/** Any photo of a person the app downloads. */
export const anyPhotoSchema = z.union([realPhotoSchema, commonsPhotoSchema]);
export type CommonsPhoto = z.infer<typeof commonsPhotoSchema>;

const onePerPlayer = (photos: readonly { player: string }[]) =>
	new Set(photos.map(({ player }) => player)).size === photos.length;

export const commonsPhotosSchema = z.strictObject({
	photos: z.array(commonsPhotoSchema).refine(onePerPlayer),
});

export const realPhotosSchema = z.strictObject({
	provenance: lolesportsProvenance,
	photos: z.array(realPhotoSchema).refine(onePerPlayer),
});

export type RealPhotos = z.infer<typeof realPhotosSchema>;
