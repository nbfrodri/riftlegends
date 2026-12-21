import { z } from "zod";
import { checkDuplicates } from "./content-validation.ts";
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

export const realPhotoSchema = z.strictObject({
	player: z.string().min(1),
	url: z.string().refine((value) => parseRiotPhotoUrl(value) !== undefined),
	...riotImageMetadata(maxPlayerPhotoBytes),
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

export const staffPhotoOrigin = "https://static.wikia.nocookie.net";
export const staffPhotoBase = `${staffPhotoOrigin}/lolesports_gamepedia_en/images/`;

/** Match before URL normalization. MediaWiki repeats the first digest digit. */
export function parseStaffPhotoUrl(value: string): URL | undefined {
	if (!value.startsWith(staffPhotoBase) || value.trim() !== value) return;
	const match = /^([a-f0-9])\/\1[a-f0-9]\/([A-Za-z0-9_.%-]{1,600})$/.exec(
		value.slice(staffPhotoBase.length),
	);
	if (!match?.[2]) return;
	try {
		const name = decodeURIComponent(match[2]);
		// Reject disambiguators, encoded separators and double encoding.
		if (
			!/^[\p{L}\p{M}\p{N}_.-]{1,200}\.(?:png|jpe?g|webp)$/iu.test(name) ||
			encodeURIComponent(name) !== match[2]
		)
			return;
		return new URL(value);
	} catch {
		return undefined;
	}
}

export const staffPhotoSchema = z.strictObject({
	staff: z.string().min(1),
	url: z.string().refine((value) => parseStaffPhotoUrl(value) !== undefined),
	...riotImageMetadata(maxPlayerPhotoBytes),
});

export const staffPhotosSchema = z
	.strictObject({
		provenance: lolesportsProvenance.extend({
			source: z.literal("Leaguepedia"),
		}),
		photos: z.array(staffPhotoSchema),
	})
	.superRefine(({ photos }, ctx) =>
		checkDuplicates(ctx, "photos", photos, (row) => row.staff, "staff"),
	);
