import { deflateSync, inflateSync } from "node:zlib";

// A small PNG codec for the minimap upscale (#1310): main has no image
// library, and the image never leaves the asset cache. It reads 8-bit,
// non-interlaced grey, RGB, palette and RGBA images (with tRNS) and writes
// 8-bit RGBA; anything else throws, and the caller keeps the original file.

export interface RgbaImage {
	readonly width: number;
	readonly height: number;
	/** Straight (not premultiplied) RGBA, row by row. */
	readonly data: Uint8Array;
}

const signature = Buffer.from("89504e470d0a1a0a", "hex");
/** Bytes per pixel of each 8-bit colour type. */
const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Far above the 512×512 minimap: guards the inflated size. */
const maxPixels = 4096 * 4096;

const crcTable = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Uint8Array) {
	let c = 0xffffffff;
	for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function* chunks(bytes: Buffer) {
	if (bytes.length < 8 || !bytes.subarray(0, 8).equals(signature))
		throw new Error("Not a PNG");
	let at = 8;
	while (at + 12 <= bytes.length) {
		const length = bytes.readUInt32BE(at);
		const end = at + 12 + length;
		if (end > bytes.length) throw new Error("Truncated PNG chunk");
		const type = bytes.toString("latin1", at + 4, at + 8);
		yield { type, data: bytes.subarray(at + 8, at + 8 + length) };
		if (type === "IEND") return;
		at = end;
	}
	throw new Error("PNG without IEND");
}

const paeth = (a: number, b: number, c: number) => {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Undoes the row filters in place; `stride` bytes per row, `bpp` per pixel. */
function unfilter(raw: Buffer, height: number, stride: number, bpp: number) {
	const out = new Uint8Array(height * stride);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const row = y * stride;
		const source = y * (stride + 1) + 1;
		for (let x = 0; x < stride; x++) {
			const value = raw[source + x] ?? 0;
			const a = x >= bpp ? (out[row + x - bpp] ?? 0) : 0;
			const b = y > 0 ? (out[row - stride + x] ?? 0) : 0;
			const c = x >= bpp && y > 0 ? (out[row - stride + x - bpp] ?? 0) : 0;
			const predicted =
				filter === 0
					? 0
					: filter === 1
						? a
						: filter === 2
							? b
							: filter === 3
								? (a + b) >> 1
								: filter === 4
									? paeth(a, b, c)
									: Number.NaN;
			if (Number.isNaN(predicted)) throw new Error("Unknown PNG filter");
			out[row + x] = (value + predicted) & 0xff;
		}
	}
	return out;
}

/** Width and height from the header alone, without inflating anything. */
export function pngSize(bytes: Buffer) {
	for (const { type, data } of chunks(bytes))
		if (type === "IHDR" && data.length === 13)
			return { width: data.readUInt32BE(0), height: data.readUInt32BE(4) };
	throw new Error("PNG without IHDR");
}

export function decodePng(bytes: Buffer): RgbaImage {
	let header: Buffer | undefined;
	let palette: Buffer | undefined;
	let transparency: Buffer | undefined;
	const data: Buffer[] = [];
	for (const { type, data: body } of chunks(bytes)) {
		if (type === "IHDR") header = body;
		else if (type === "PLTE") palette = body;
		else if (type === "tRNS") transparency = body;
		else if (type === "IDAT") data.push(body);
	}
	if (header?.length !== 13) throw new Error("PNG without IHDR");
	const width = header.readUInt32BE(0);
	const height = header.readUInt32BE(4);
	const [depth, colourType, , , interlace] = header.subarray(8);
	const bpp = channels[colourType ?? -1];
	if (depth !== 8 || interlace !== 0 || !bpp)
		throw new Error("Unsupported PNG format");
	if (!width || !height || width * height > maxPixels)
		throw new Error("Unsupported PNG size");
	if (colourType === 3 && !palette) throw new Error("PNG without palette");
	const stride = width * bpp;
	const raw = inflateSync(Buffer.concat(data), {
		maxOutputLength: height * (stride + 1),
	});
	if (raw.length !== height * (stride + 1)) throw new Error("Short PNG data");
	const pixels = unfilter(raw, height, stride, bpp);
	const out = new Uint8Array(width * height * 4);
	const key =
		transparency && colourType === 2 && transparency.length >= 6
			? [0, 2, 4].map((i) => transparency.readUInt16BE(i))
			: transparency && colourType === 0 && transparency.length >= 2
				? [transparency.readUInt16BE(0)]
				: undefined;
	for (let i = 0; i < width * height; i++) {
		const p = i * bpp;
		const o = i * 4;
		let rgba: [number, number, number, number];
		if (colourType === 3) {
			const index = pixels[p] ?? 0;
			rgba = [
				palette?.[index * 3] ?? 0,
				palette?.[index * 3 + 1] ?? 0,
				palette?.[index * 3 + 2] ?? 0,
				transparency?.[index] ?? 255,
			];
		} else {
			const grey = colourType === 0 || colourType === 4;
			const r = pixels[p] ?? 0;
			const g = grey ? r : (pixels[p + 1] ?? 0);
			const b = grey ? r : (pixels[p + 2] ?? 0);
			const alpha =
				colourType === 4
					? (pixels[p + 1] ?? 255)
					: colourType === 6
						? (pixels[p + 3] ?? 255)
						: key?.every((k, c) => k === [r, g, b][c])
							? 0
							: 255;
			rgba = [r, g, b, alpha];
		}
		out.set(rgba, o);
	}
	return { width, height, data: out };
}

function chunk(type: string, data: Buffer) {
	const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
}

/** 8-bit RGBA, each row with the filter that leaves the smallest residue. */
export function encodePng({ width, height, data }: RgbaImage): Buffer {
	const stride = width * 4;
	const raw = Buffer.alloc(height * (stride + 1));
	const candidate = new Uint8Array(stride);
	for (let y = 0; y < height; y++) {
		const row = y * stride;
		let best = Number.POSITIVE_INFINITY;
		for (let filter = 0; filter <= 4; filter++) {
			let cost = 0;
			for (let x = 0; x < stride; x++) {
				const a = x >= 4 ? (data[row + x - 4] as number) : 0;
				const b = y > 0 ? (data[row - stride + x] as number) : 0;
				const c = x >= 4 && y > 0 ? (data[row - stride + x - 4] as number) : 0;
				const predicted =
					filter === 0
						? 0
						: filter === 1
							? a
							: filter === 2
								? b
								: filter === 3
									? (a + b) >> 1
									: paeth(a, b, c);
				const value = ((data[row + x] as number) - predicted) & 0xff;
				candidate[x] = value;
				cost += value < 128 ? value : 256 - value;
				if (cost >= best) break;
			}
			if (cost < best) {
				best = cost;
				raw[y * (stride + 1)] = filter;
				raw.set(candidate, y * (stride + 1) + 1);
			}
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 6, 0, 0, 0], 8);
	return Buffer.concat([
		signature,
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(raw)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}
