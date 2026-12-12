import { describe, expect, it } from "vitest";
import { upscaleMinimap, upscaleMinimapPng } from "./minimap-upscale";
import { encodePng, type RgbaImage } from "./png";

const art = [180, 140, 90] as const;
const luma = (r: number, g: number, b: number) =>
	0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Like the minimap: art cut hard out of a colour key, its edge anti-aliased
 * against black, so a dark ring of opaque pixels runs round it.
 */
function keyedDisc(size = 24, radius = 8): RgbaImage {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const i = (y * size + x) * 4;
			const distance = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
			if (distance > radius) {
				data.set([1, 1, 1, 0], i);
				continue;
			}
			const shade = distance > radius - 1.5 ? 0.4 : 1;
			data.set([...art.map((c) => Math.round(c * shade)), 255], i);
		}
	return { width: size, height: size, data };
}

const at = (image: RgbaImage, x: number, y: number) => {
	const i = (y * image.width + x) * 4;
	return [...image.data.subarray(i, i + 4)] as [number, number, number, number];
};

describe("the minimap upscale, option B (#1310)", () => {
	const source = keyedDisc();
	const out = upscaleMinimap(source);

	it("doubles the size, no more", () => {
		expect([out.width, out.height]).toEqual([48, 48]);
		expect(out.data).toHaveLength(48 * 48 * 4);
	});

	it("keeps the art's colour inside and the outside transparent", () => {
		const [r, g, b, a] = at(out, 24, 24);
		expect(a).toBe(255);
		for (const [got, want] of [
			[r, art[0]],
			[g, art[1]],
			[b, art[2]],
		] as const)
			expect(Math.abs(got - want)).toBeLessThanOrEqual(6);
		expect(at(out, 0, 0)[3]).toBe(0);
		expect(at(out, 47, 47)[3]).toBe(0);
	});

	it("turns the dark fringe into a soft edge instead of a dark halo", () => {
		const inner = luma(...art);
		let soft = 0;
		for (let y = 0; y < out.height; y++)
			for (let x = 0; x < out.width; x++) {
				const [r, g, b, a] = at(out, x, y);
				if (a > 0 && a < 255) soft++;
				if (a >= 128) expect(luma(r, g, b)).toBeGreaterThan(0.75 * inner);
			}
		expect(soft).toBeGreaterThan(0);
	});

	it("is the same for the same image and leaves its input untouched", () => {
		const copy = keyedDisc();
		expect(upscaleMinimap(copy)).toEqual(out);
		expect(copy).toEqual(keyedDisc());
	});

	it("refuses an image larger than the minimap or not square, before any plane", () => {
		const blank = (width: number, height: number) => ({
			width,
			height,
			data: new Uint8Array(width * height * 4),
		});
		expect(() => upscaleMinimap(blank(513, 513))).toThrow(/minimap size/);
		expect(() => upscaleMinimap(blank(16, 8))).toThrow(/minimap size/);
		// From the PNG, the size is checked before the image is even decoded.
		expect(() => upscaleMinimapPng(encodePng(blank(600, 600)))).toThrow(
			/PNG size: 600×600/,
		);
		const png = upscaleMinimapPng(encodePng(keyedDisc()));
		expect(png.readUInt32BE(16)).toBe(48);
	});
});
