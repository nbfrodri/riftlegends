import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { encodePng } from "../../apps/desktop/src/main/assets/png.ts";
import { headOf, measureHead, type Silhouette } from "./photo-head.ts";

// #2066: the head in a cut-out photo, on silhouettes drawn here: the photos
// themselves are Riot's and never in the repo.

const WIDTH = 200;
const HEIGHT = 160;

type Shape = (x: number, y: number) => boolean;
const ellipse =
	(cx: number, cy: number, rx: number, ry: number): Shape =>
	(x, y) =>
		((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const rect =
	(left: number, top: number, right: number, bottom: number): Shape =>
	(x, y) =>
		x >= left && x < right && y >= top && y < bottom;

const draw = (...shapes: Shape[]): Silhouette => {
	const mask = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
		Number(shapes.some((has) => has(i % WIDTH, Math.floor(i / WIDTH)))),
	);
	return { width: WIDTH, height: HEIGHT, mask };
};

interface Pose {
	cx: number;
	top: number;
	rx: number;
	ry: number;
	/** How far the shoulders are to a side of the head. */
	lean: number;
}
const FRONT: Pose = { cx: 100, top: 10, rx: 30, ry: 40, lean: 0 };

/** Head, neck and shoulders down to the edge of the photo. */
function person({ cx, top, rx, ry, lean }: Pose): Shape[] {
	const chin = top + 2 * ry;
	return [
		ellipse(cx, top + ry, rx, ry),
		rect(cx - rx * 0.6, top + ry, cx + rx * 0.6, HEIGHT),
		ellipse(cx + lean, HEIGHT + 5, rx * 2.2, HEIGHT + 5 - chin - ry * 0.2),
	];
}

const boxOf = (...shapes: Shape[]) => {
	const box = headOf(draw(...shapes))?.box;
	if (!box) throw new Error("no head found");
	const [x, y, width, height] = box;
	return { left: x, top: y, right: x + width, bottom: y + height, width };
};

/** The box takes the whole head in, and little else. */
function expectHead(box: ReturnType<typeof boxOf>, pose: Pose, slack = 4) {
	expect(box.left).toBeLessThanOrEqual(pose.cx - pose.rx + 1);
	expect(box.right).toBeGreaterThanOrEqual(pose.cx + pose.rx);
	expect(box.top).toBeLessThanOrEqual(pose.top + 1);
	expect(box.left).toBeGreaterThanOrEqual(pose.cx - pose.rx - slack);
	expect(box.right).toBeLessThanOrEqual(pose.cx + pose.rx + slack);
	expect(box.top).toBeGreaterThanOrEqual(pose.top - slack);
	expect(box.bottom).toBeGreaterThan(pose.top + pose.ry * 1.4);
	expect(box.bottom).toBeLessThan(HEIGHT);
}

describe("the head of a silhouette", () => {
	test("goes from the crown to the neck", () => {
		expectHead(boxOf(...person(FRONT)), FRONT);
	});

	test("is found wherever the person stands, whatever their size and lean", async () => {
		const poses = fc.record({
			cx: fc.integer({ min: 50, max: 150 }),
			top: fc.integer({ min: 0, max: 25 }),
			rx: fc.integer({ min: 20, max: 34 }),
			ry: fc.integer({ min: 28, max: 42 }),
			lean: fc.integer({ min: -20, max: 20 }),
		});
		await fc.assert(
			fc.property(poses, (pose) => {
				// A face is taller than wide, and not twice.
				fc.pre(pose.ry > pose.rx && pose.ry < 1.6 * pose.rx);
				expectHead(boxOf(...person(pose)), pose);
			}),
		);
	});

	test.each([
		[
			"a hand in the air next to it",
			[ellipse(24, 14, 10, 12), rect(18, 14, 30, 140)],
		],
		[
			"a fist by the shoulder",
			[ellipse(158, 85, 13, 13), rect(150, 85, 166, 150)],
		],
		["specks", [rect(3, 0, 5, 2), rect(180, 1, 182, 2)]],
	])("is not fooled by %s", (_, extra) => {
		expectHead(boxOf(...person(FRONT), ...extra), FRONT);
	});

	test("takes in the hair, a cap and its visor", () => {
		const cap = [ellipse(100, 24, 36, 18), rect(100, 28, 146, 34)];
		const box = boxOf(...person(FRONT), ...cap);
		expect(box.top).toBeLessThanOrEqual(7);
		expect(box.left).toBeLessThanOrEqual(65);
		expect(box.right).toBeGreaterThanOrEqual(146);
	});

	test("goes on under a bun, which narrows before the head does", () => {
		const box = boxOf(
			...person({ ...FRONT, top: 30 }),
			ellipse(100, 26, 14, 14),
		);
		expect(box.top).toBeLessThanOrEqual(13);
		expect(box.left).toBeLessThanOrEqual(71);
		expect(box.right).toBeGreaterThanOrEqual(130);
	});

	test("has the chin in, a little under the narrowest row", () => {
		const box = boxOf(
			rect(70, 10, 130, 80),
			rect(84, 80, 116, 95),
			rect(30, 95, 170, HEIGHT),
		);
		expect(box.bottom).toBeGreaterThanOrEqual(85);
		expect(box.bottom).toBeLessThan(95);
	});

	test("does not take in a fist that touches the neck", () => {
		const fist = [ellipse(134, 82, 12, 10), rect(114, 90, 146, 94)];
		expectHead(boxOf(...person(FRONT), ...fist), FRONT);
	});

	test("comes with where the person ends, if the photo goes on", () => {
		const cut = draw(...person(FRONT));
		expect(headOf(cut)?.end).toBe(HEIGHT);
		cut.mask.fill(0, (HEIGHT - 12) * WIDTH);
		// A speck under the shirt is not the person.
		cut.mask.fill(1, (HEIGHT - 3) * WIDTH, (HEIGHT - 3) * WIDTH + 4);
		expect(headOf(cut)?.end).toBe(HEIGHT - 12);
	});

	test("of two people is the box of both", () => {
		const one = { cx: 60, top: 10, rx: 22, ry: 30, lean: 0 };
		const other = { cx: 140, top: 24, rx: 20, ry: 28, lean: 0 };
		const box = boxOf(...person(one), ...person(other));
		expect(box.left).toBeLessThanOrEqual(39);
		expect(box.right).toBeGreaterThanOrEqual(160);
		expect(box.top).toBeLessThanOrEqual(11);
		expect(box.bottom).toBeGreaterThan(24 + 28);
	});

	test.each([
		["nobody", []],
		["a whole rectangle", [rect(0, 0, WIDTH, HEIGHT)]],
		[
			"hair down to the edge, with no neck to see",
			[ellipse(100, 150, 70, 140)],
		],
		[
			"only a hand",
			[ellipse(100, 20, 8, 10), rect(96, 20, 104, 60), rect(80, 60, 120, 70)],
		],
	])("is not made up in %s", (_, shapes) => {
		expect(headOf(draw(...shapes))).toBeUndefined();
	});

	test("in any image is nothing or a box inside it", async () => {
		const images = fc
			.record({
				width: fc.integer({ min: 1, max: 24 }),
				height: fc.integer({ min: 1, max: 24 }),
			})
			.chain(({ width, height }) =>
				fc
					.uint8Array({
						minLength: width * height,
						maxLength: width * height,
						max: 1,
					})
					.map((mask) => ({ width, height, mask })),
			);
		await fc.assert(
			fc.property(images, (image) => {
				const [x, y, width, height] = headOf(image)?.box ?? [0, 0, 1, 1];
				expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
				expect(Math.min(width, height)).toBeGreaterThan(0);
				expect(x + width).toBeLessThanOrEqual(image.width);
				expect(y + height).toBeLessThanOrEqual(image.height);
			}),
		);
	});
});

describe("the head of a file", () => {
	/** A photo with room to the right of it, if wider than the drawing. */
	const png = (alphaOf: (inside: number) => number, width = WIDTH) => {
		const { mask } = draw(...person(FRONT));
		const data = new Uint8Array(width * HEIGHT * 4);
		for (let y = 0; y < HEIGHT; y++)
			for (let x = 0; x < width; x++) {
				const inside = x < WIDTH ? (mask[y * WIDTH + x] ?? 0) : 0;
				data[(y * width + x) * 4 + 3] = alphaOf(inside);
			}
		return encodePng({ width, height: HEIGHT, data });
	};
	const cutOut = (inside: number) => inside * 255;

	test("is read off its transparency", () => {
		const { box } = headOf(draw(...person(FRONT))) ?? {};
		expect(measureHead(png(cutOut))).toEqual({
			image: [WIDTH, HEIGHT],
			box,
			end: HEIGHT,
		});
		expect(measureHead(png(cutOut, 2048))).toEqual({
			image: [2048, HEIGHT],
			box,
			end: HEIGHT,
		});
	});

	test("does not count a faint halo as the person", () => {
		const halo = png((inside) => (inside ? 255 : 30));
		expect(measureHead(halo)).toEqual(headOf(draw(...person(FRONT))));
	});

	test("is not looked for in an image too large to be a photo", () => {
		expect(measureHead(png(cutOut, 2049))).toBeUndefined();
		// A small file that says it is huge: nothing is reserved for it.
		const claim = png(cutOut);
		claim.writeUInt32BE(2 ** 31 - 1, 16);
		claim.writeUInt32BE(2 ** 31 - 1, 20);
		expect(measureHead(claim)).toBeUndefined();
	});

	test("is not looked for in more pixels than the header says", () => {
		const claim = png(cutOut);
		claim.writeUInt32BE(20, 16);
		expect(measureHead(claim)).toBeUndefined();
	});

	test("is unknown without transparency, or when it cannot be read", () => {
		expect(measureHead(png(() => 255))).toBeUndefined();
		expect(measureHead(Buffer.from("ffd8ffe0", "hex"))).toBeUndefined();
	});
});
