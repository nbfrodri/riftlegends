import { createHash } from "node:crypto";
import {
	maxPlayerPhotoBytes,
	sniffImageMime,
} from "@rift-legends/contracts/real-logos";
import {
	type PhotoHead,
	photoHeadSchema,
} from "@rift-legends/contracts/real-photos";
import { headVersion, measureHead } from "./photo-head.ts";

export interface ImageDigest {
	sha256: string;
	size: number;
	mime: string;
}

export class Permanent extends Error {}

/**
 * A reader throws it when a cached entry has an older shape than it needs:
 * online the entry is requested again and replaced, offline it is an error.
 */
export class StaleCache extends Error {}

const readBytes =
	(limit: number) =>
	async (response: Response): Promise<Buffer> => {
		const declared = Number(response.headers.get("content-length") ?? 0);
		if (declared > limit) throw new Permanent("Image is too large");
		const chunks: Uint8Array[] = [];
		let size = 0;
		for await (const chunk of response.body ?? []) {
			size += chunk.length;
			if (size > limit) throw new Permanent("Image is too large");
			chunks.push(chunk);
		}
		return Buffer.concat(chunks);
	};

function digestOf(bytes: Buffer): ImageDigest {
	const mime = sniffImageMime(bytes);
	if (!mime) throw new Permanent("Not a PNG, JPEG or WebP image");
	return {
		sha256: createHash("sha256").update(bytes).digest("hex"),
		size: bytes.length,
		mime,
	};
}

export const readImage = (limit: number) => {
	const read = readBytes(limit);
	return async (response: Response) => digestOf(await read(response));
};

export interface PhotoDigest extends ImageDigest {
	/** `measureHead`'s version, so that a new one measures again. */
	measured: number;
	head?: PhotoHead | undefined;
}

export async function readPhoto(response: Response): Promise<PhotoDigest> {
	const bytes = await readBytes(maxPlayerPhotoBytes)(response);
	return {
		...digestOf(bytes),
		measured: headVersion,
		head: measureHead(bytes),
	};
}

export function parseDigest(body: unknown): ImageDigest {
	const { sha256, size, mime } = (body ?? {}) as Partial<ImageDigest>;
	if (
		typeof sha256 !== "string" ||
		!/^[0-9a-f]{64}$/.test(sha256) ||
		!Number.isSafeInteger(size) ||
		typeof mime !== "string"
	)
		throw new Error("Invalid image digest");
	return { sha256, size: size as number, mime };
}

export function parsePhotoDigest(body: unknown): PhotoDigest {
	const { measured, head } = (body ?? {}) as Partial<PhotoDigest>;
	if (measured !== headVersion)
		throw new StaleCache("Photo digest measured by another version (#2066)");
	return {
		...parseDigest(body),
		measured,
		head: photoHeadSchema.optional().parse(head),
	};
}
