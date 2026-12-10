import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodePng, encodePng, pngSize, type RgbaImage } from "./png";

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
	it("reads RGB with a colour key as transparent pixels, through every row filter", () => {
		// Filters: none, sub, up, average, paeth; the key is (1,1,1) like the minimap.
		const rows = [
			[0, 1, 1, 1, 200, 100, 50],
			[1, 10, 20, 30, 5, 5, 5],
			[2, 1, 1, 1, 0, 0, 0],
			[3, 20, 20, 20, 10, 10, 10],
			[4, 0, 0, 0, 1, 1, 1],
		];
		const image = decodePng(
			handPng(2, 5, 2, rows, [chunk("tRNS", Buffer.from([0, 1, 0, 1, 0, 1]))]),
		);
		expect([image.width, image.height]).toEqual([2, 5]);
		expect(pixel(image, 0, 0)).toEqual([1, 1, 1, 0]);
		expect(pixel(image, 1, 0)).toEqual([200, 100, 50, 255]);
		expect(pixel(image, 1, 1)).toEqual([15, 25, 35, 255]);
		expect(pixel(image, 0, 2)).toEqual([11, 21, 31, 255]);
		expect(pixel(image, 1, 2)).toEqual([15, 25, 35, 255]);
		// Average: left plus half of up, rounded down.
		expect(pixel(image, 0, 3)).toEqual([25, 30, 35, 255]);
		expect(pixel(image, 1, 3)).toEqual([30, 37, 45, 255]);
		// Paeth: both pixels predict from up here.
		expect(pixel(image, 0, 4)).toEqual([25, 30, 35, 255]);
		expect(pixel(image, 1, 4)).toEqual([31, 38, 46, 255]);
	});

	it("reads RGBA, grey and palette images", () => {
		expect(pixel(decodePng(handPng(1, 1, 6, [[0, 9, 8, 7, 6]])), 0, 0)).toEqual(
			[9, 8, 7, 6],
		);
		expect(pixel(decodePng(handPng(1, 1, 0, [[0, 77]])), 0, 0)).toEqual([
			77, 77, 77, 255,
		]);
		const palette = decodePng(
			handPng(
				2,
				1,
				3,
				[[0, 1, 0]],
				[
					chunk("PLTE", Buffer.from([10, 20, 30, 40, 50, 60])),
					chunk("tRNS", Buffer.from([0])),
				],
			),
		);
		expect(pixel(palette, 0, 0)).toEqual([40, 50, 60, 255]);
		expect(pixel(palette, 1, 0)).toEqual([10, 20, 30, 0]);
	});

	it("refuses what it does not read instead of guessing", () => {
		expect(() => decodePng(Buffer.from("not a png"))).toThrow();
		expect(() =>
			decodePng(handPng(1, 1, 2, [[0, 0, 0, 0, 0, 0, 0]], [], { depth: 16 })),
		).toThrow();
		expect(() =>
			decodePng(handPng(1, 1, 2, [[0, 1, 2, 3]], [], { interlace: 1 })),
		).toThrow();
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
			expect(() => pngSize(png)).toThrow();
			expect(() => decodePng(png)).toThrow();
		}
		expect(pngSize(small)).toEqual({ width: 1, height: 1 });
	});

	it("writes an RGBA image that reads back the same", () => {
		const data = new Uint8Array(3 * 2 * 4).map((_, i) => (i * 37) % 256);
		const image = { width: 3, height: 2, data };
		expect(decodePng(encodePng(image))).toEqual(image);
	});
});
