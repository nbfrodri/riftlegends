import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodePng, encodePng, pngHeader, type RgbaImage } from "./png";

const crcTable = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});
const crc32 = (bytes: Buffer) => {
	let c = 0xffffffff;
	for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
	const body = Buffer.concat([Buffer.from(type), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
};

/** A PNG written by hand: 8-bit, one filter per row, optional extra chunks. */
function handPng(
	width: number,
	height: number,
	colourType: number,
	rows: number[][],
	extra: Buffer[] = [],
	{ depth = 8, interlace = 0 } = {},
) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([depth, colourType, 0, 0, interlace], 8);
	return Buffer.concat([
		Buffer.from("89504e470d0a1a0a", "hex"),
		chunk("IHDR", header),
		...extra,
		chunk("IDAT", deflateSync(Buffer.from(rows.flat()))),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

const pixel = (image: RgbaImage, x: number, y: number) => [
	...image.data.subarray(
		(y * image.width + x) * 4,
		(y * image.width + x) * 4 + 4,
	),
];

describe("PNG codec of the minimap (#1310)", () => {
	it("reads RGB with a colour key as transparent pixels, through the row filters", () => {
		// Filters: none and sub; the key is (1,1,1) like the minimap.
		const rows = [
			[0, 1, 1, 1, 200, 100, 50],
			[1, 10, 20, 30, 5, 5, 5],
		];
		const image = decodePng(
			handPng(2, 2, 2, rows, [chunk("tRNS", Buffer.from([0, 1, 0, 1, 0, 1]))]),
			4096,
		);
		expect([image.width, image.height]).toEqual([2, 2]);
		expect(pixel(image, 0, 0)).toEqual([1, 1, 1, 0]);
		expect(pixel(image, 1, 0)).toEqual([200, 100, 50, 255]);
		expect(pixel(image, 1, 1)).toEqual([15, 25, 35, 255]);
	});

	it("reads RGBA, grey and palette images", () => {
		expect(
			pixel(decodePng(handPng(1, 1, 6, [[0, 9, 8, 7, 6]]), 4096), 0, 0),
		).toEqual([9, 8, 7, 6]);
		expect(pixel(decodePng(handPng(1, 1, 0, [[0, 77]]), 4096), 0, 0)).toEqual([
			77, 77, 77, 255,
		]);
		const palette = decodePng(
			handPng(
				2,
				2,
				3,
				[
					[0, 1, 0],
					[0, 0, 1],
				],
				[
					chunk("PLTE", Buffer.from([10, 20, 30, 40, 50, 60])),
					chunk("tRNS", Buffer.from([0])),
				],
			),
			4096,
		);
		expect(pixel(palette, 0, 0)).toEqual([40, 50, 60, 255]);
		expect(pixel(palette, 1, 0)).toEqual([10, 20, 30, 0]);
	});

	it("reads an image that is not square", () => {
		const rows = [[0, 1, 2, 3, 4, 5, 6]];
		const { width, height } = decodePng(handPng(2, 1, 2, rows), 2);
		expect([width, height]).toEqual([2, 1]);
	});

	it("refuses what it does not read instead of guessing", () => {
		const ok = handPng(1, 1, 2, [[0, 1, 2, 3]]);
		expect(decodePng(ok, 4096).width).toBe(1);
		const bad = {
			"not a PNG": Buffer.from("not a png"),
			truncated: ok.subarray(0, ok.length - 6),
			"a corrupt chunk": Buffer.from(ok).fill(0xee, 40, 44),
			"data after the end": Buffer.concat([ok, Buffer.from([1, 2, 3])]),
			"zero size": handPng(0, 0, 2, []),
			"16-bit": handPng(1, 1, 2, [[0, 0, 0, 0, 0, 0, 0]], [], { depth: 16 }),
			interlaced: handPng(1, 1, 2, [[0, 1, 2, 3]], [], { interlace: 1 }),
			"an unknown colour type": handPng(1, 1, 5, [[0, 1]]),
			"short image data": handPng(2, 2, 2, [[0, 1, 2, 3, 4, 5, 6]]),
			// Rows of a 9000-px image behind a 1×1 header: must not inflate.
			"image data larger than its header": handPng(1, 1, 2, [
				Array.from({ length: 9000 * 3 + 1 }, () => 0),
			]),
		};
		for (const [what, png] of Object.entries(bad))
			expect(() => decodePng(png, 4096), what).toThrow();
		// Above the caller's limit, before anything is inflated.
		for (const [width, height] of [
			[8, 8],
			[8, 1],
			[1, 8],
		] as const)
			expect(() => decodePng(handPng(width, height, 2, []), 4)).toThrow(/size/);
	});

	it("takes the header only as the first chunk, and only once", () => {
		const header = (side: number) => {
			const body = Buffer.alloc(13);
			body.writeUInt32BE(side, 0);
			body.writeUInt32BE(side, 4);
			body.set([8, 2, 0, 0, 0], 8);
			return chunk("IHDR", body);
		};
		const small = handPng(1, 1, 2, [[0, 1, 2, 3]]);
		const signature = small.subarray(0, 8);
		const rest = small.subarray(8);
		// A second header after a small one: a size check must not see 1×1
		// while the decoder reads 20000×20000.
		const twice = Buffer.concat([
			signature,
			rest.subarray(0, 25),
			header(20_000),
			rest.subarray(25),
		]);
		// Another chunk before the header.
		const late = Buffer.concat([
			signature,
			chunk("tEXt", Buffer.from("a\0b")),
			rest,
		]);
		for (const png of [twice, late]) {
			expect(() => pngHeader(png)).toThrow();
			expect(() => decodePng(png, 4096)).toThrow();
		}
		expect(pngHeader(small)).toMatchObject({ width: 1, height: 1 });
	});

	it("never inflates a compressed colour profile or text chunk", () => {
		// fast-png inflates an iCCP chunk without a limit: a few kB could be
		// gigabytes. Here they hold data that is not even zlib, so reading the
		// image shows they were dropped, not inflated.
		const garbage = Buffer.from("not zlib at all, but long enough");
		const extras = [
			chunk("iCCP", Buffer.concat([Buffer.from("p\0\0"), garbage])),
			chunk("zTXt", Buffer.concat([Buffer.from("k\0\0"), garbage])),
			chunk("iTXt", Buffer.concat([Buffer.from("k\0\x01\0\0\0"), garbage])),
		];
		for (const extra of extras) {
			const image = decodePng(handPng(1, 1, 2, [[0, 1, 2, 3]], [extra]), 4096);
			expect(pixel(image, 0, 0)).toEqual([1, 2, 3, 255]);
		}
	});

	it("writes an RGBA image that reads back the same", () => {
		const data = new Uint8Array(3 * 3 * 4).map((_, i) => (i * 37) % 256);
		const image = { width: 3, height: 3, data };
		expect(decodePng(encodePng(image), 4096)).toEqual(image);
	});
});
