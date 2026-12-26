import { inflateSync } from "node:zlib";
import { convertIndexedToRgb, decode, encode } from "fast-png";

// PNG in and out, with fast-png: for the minimap upscale (#1310) and, in the
// data pipeline, to measure the photos of the players (#2066). The file is
// a download, so before fast-png reads it this module checks its structure:
// one header as the first chunk, an end chunk with nothing after it, a size
// within the caller's limit and image data that inflates to exactly that
// size, and fast-png gets only the chunks of the image itself. fast-png
// allocates by the header and inflates without a limit, so none of that is
// left to it. Anything else throws; the caller keeps the file.

export interface RgbaImage {
	readonly width: number;
	readonly height: number;
	/** Straight (not premultiplied) RGBA, row by row. */
	readonly data: Uint8Array;
}

export interface PngHeader {
	readonly width: number;
	readonly height: number;
	readonly depth: number;
	readonly colourType: number;
	readonly interlace: number;
}

const signature = Buffer.from("89504e470d0a1a0a", "hex");
/** Bytes per pixel of each 8-bit colour type. */
const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

type Chunk = { type: string; data: Buffer; raw: Buffer };

/** The chunks the image is made of; every other one is left out. */
const critical = ({ type }: Chunk) =>
	["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(type);

/** The chunks, by their lengths alone; nothing is inflated. */
function chunks(bytes: Uint8Array): Chunk[] {
	const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.length < 8 || !view.subarray(0, 8).equals(signature))
		throw new Error("Not a PNG");
	const found: Chunk[] = [];
	let at = 8;
	while (at + 12 <= view.length) {
		const length = view.readUInt32BE(at);
		const end = at + 12 + length;
		if (end > view.length) throw new Error("Truncated PNG chunk");
		const type = view.toString("latin1", at + 4, at + 8);
		found.push({
			type,
			data: view.subarray(at + 8, at + 8 + length),
			raw: view.subarray(at, end),
		});
		if (type === "IEND") {
			if (end !== view.length) throw new Error("Data after the PNG end");
			return found;
		}
		at = end;
	}
	throw new Error("PNG without IEND");
}

/** The header, which must be the first chunk and the only IHDR. */
function header(found: Chunk[]): PngHeader {
	const [first] = found;
	if (first?.type !== "IHDR" || first.data.length !== 13)
		throw new Error("PNG without a leading IHDR");
	if (found.some(({ type }, i) => type === "IHDR" && i > 0))
		throw new Error("PNG with two IHDR");
	const { data } = first;
	return {
		width: data.readUInt32BE(0),
		height: data.readUInt32BE(4),
		depth: data[8] ?? 0,
		colourType: data[9] ?? 0,
		interlace: data[12] ?? 0,
	};
}

/** The header of a well-formed PNG, without reading its pixels. */
export function pngHeader(bytes: Uint8Array): PngHeader {
	return header(chunks(bytes));
}

/**
 * The image as RGBA, only if it is at most `maxSide` a side, 8-bit
 * and not interlaced. Everything is checked before a pixel is allocated.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function decodePng(bytes: Uint8Array, maxSide: number): RgbaImage {
	const found = chunks(bytes);
	const { width, height, depth, colourType, interlace } = header(found);
	const bpp = channels[colourType];
	if (depth !== 8 || interlace !== 0 || !bpp)
		throw new Error("Unsupported PNG format");
	if (Math.min(width, height) < 1 || Math.max(width, height) > maxSide)
		throw new Error(`Unsupported PNG size: ${width}×${height}`);
	const expected = height * (width * bpp + 1);
	const idat = Buffer.concat(
		found.filter(({ type }) => type === "IDAT").map(({ data }) => data),
	);
	// Bounded: a small file cannot inflate to gigabytes here or in fast-png.
	if (inflateSync(idat, { maxOutputLength: expected }).length !== expected)
		throw new Error("PNG data of the wrong size");
	// fast-png reads only what the image needs: chunks it would inflate
	// without a limit, like a colour profile, never reach it.
	const png = decode(
		Buffer.concat([signature, ...found.filter(critical).map(({ raw }) => raw)]),
		{ checkCrc: true },
	);
	if (png.width !== width || png.height !== height || png.depth !== 8)
		throw new Error("PNG read differently than its header");
	const indexed = colourType === 3;
	const rgb = indexed ? convertIndexedToRgb(png) : png.data;
	const step = indexed ? (png.palette?.[0]?.length ?? 3) : bpp;
	const grey = colourType === 0 || colourType === 4;
	const key = indexed ? undefined : png.transparency;
	const out = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++) {
		const p = i * step;
		const r = rgb[p] ?? 0;
		const g = grey ? r : (rgb[p + 1] ?? 0);
		const b = grey ? r : (rgb[p + 2] ?? 0);
		const keyed = grey
			? key?.[0] === r
			: key?.[0] === r && key[1] === g && key[2] === b;
		const alpha =
			colourType === 4
				? (rgb[p + 1] ?? 255)
				: step === 4
					? (rgb[p + 3] ?? 255)
					: keyed
						? 0
						: 255;
		out.set([r, g, b, alpha], i * 4);
	}
	return { width, height, data: out };
}

/** 8-bit RGBA PNG. */
export function encodePng({ width, height, data }: RgbaImage): Buffer {
	return Buffer.from(encode({ width, height, data, channels: 4, depth: 8 }));
}
