import { readFileSync } from "node:fs";
import {
	type PhotoHead,
	realPhotosSchema,
} from "@rift-legends/contracts/real-photos";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { DRAWING, framing } from "./photo-framing";

// #2066: the numbers of every real photo in every slot of the app. The photos
// are Riot's and never in the repo; where the head is in them, is.

const { photos } = realPhotosSchema.parse(
	JSON.parse(
		readFileSync(
			new URL(
				"../../../../../packages/core/content/real/photos.json",
				import.meta.url,
			),
			"utf8",
		),
	),
);

type Slot = readonly [width: number, height: number];

/**
 * Every slot of the app, measured at 1280×720, 1366×768 and 1920×1080;
 * those of choosing a club, at 2560×1440 too.
 */
const SLOTS: Record<string, readonly Slot[]> = {
	"draft board, MVP": [
		[48, 64],
		[64, 80],
	],
	"next series": [
		[77, 60],
		[82, 65],
		[115, 91],
		[77, 115],
		[82, 123],
		[115, 173],
	],
	"home alerts": [
		[30, 36],
		[31, 38],
		[41, 50],
	],
	"team roster": [
		[29, 36],
		[31, 38],
		[35, 44],
	],
	"player, team and staff lists": [
		[18, 22],
		[24, 28],
	],
	finances: [
		[40, 50],
		[43, 54],
		[60, 76],
	],
	"result: what decided the draft": [
		[26, 34],
		[28, 36],
		[39, 51],
	],
	"roles of the draft": [
		[58, 72],
		[61, 77],
		[86, 108],
	],
	"face to face": [
		[50, 50],
		[66, 66],
	],
	"club poster": [
		[202, 284],
		[216, 311],
		[304, 390],
		[431, 532],
	],
	"club coach and substitutes": [
		[76, 88],
		[40, 44],
	],
	"clubs compared": [
		[120, 184],
		[120, 211],
		[129, 210],
		[129, 237],
		[183, 303],
		[183, 312],
		[246, 427],
		[246, 436],
	],
	"player card": [
		[357, 479],
		[380, 511],
		[421, 677],
	],
	"two player cards": [
		[288, 506],
		[307, 540],
		[340, 709],
	],
	"what the player weighs in a contract": [
		[36, 36],
		[48, 46],
		[43, 43],
		[57, 55],
	],
	"market value": [
		[74, 56],
		[79, 60],
		[87, 66],
		[74, 80],
		[79, 85],
		[87, 95],
	],
};

/** A length in container units, in the pixels of a slot. */
function pixels(length: unknown, [width, height]: Slot): number {
	const plain = String(length)
		.replace(/(-?[\d.]+)cqh/g, (_, n) => String((n * height) / 100))
		.replace(/(-?[\d.]+)cqw/g, (_, n) => String((n * width) / 100))
		.replace(/(\d)px/g, "$1")
		.replaceAll("calc", "");
	const terms = plain.replace(/(min|max)\(/g, "Math.$1(");
	if (!/^(?:Math\.(?:min|max)|[\d\s.,()*-])+$/.test(terms))
		throw new Error(`Not a length this test knows: ${length}`);
	return new Function(`return ${terms}`)();
}

/** Where the photo and its head end up, from the slot's top left corner. */
function place(measured: PhotoHead, slot: Slot) {
	const { image, box, end } = measured;
	const style = framing(measured);
	const scale = pixels(style.height, slot) / image[1];
	const left = pixels(style.left, slot);
	const bottom = slot[1] - pixels(style.bottom, slot);
	const top = bottom - image[1] * scale;
	const [x, y, width, height] = box;
	return {
		/** Where the person ends: under it the photo is empty. */
		end: top + end * scale,
		top,
		head: {
			left: left + x * scale,
			top: top + y * scale,
			right: left + (x + width) * scale,
			bottom: top + (y + height) * scale,
			width: width * scale,
			height: height * scale,
		},
	};
}

/** Rounded lengths leave the edges a hair away. */
const NEAR = 0.05;
/** Under someone who ends before the photo does, their faint last row. */
const FAINT = 1;

function expectWellFramed(measured: PhotoHead, slot: Slot) {
	const [width, height] = slot;
	const { head, end } = place(measured, slot);
	expect(head.left).toBeGreaterThan(0);
	expect(head.right).toBeLessThan(width);
	expect(head.top).toBeGreaterThanOrEqual(-NEAR);
	const under = measured.end < measured.image[1] ? FAINT : 0;
	expect(head.bottom).toBeLessThanOrEqual(height + under + NEAR);
	expect(Math.abs((head.left + head.right) / 2 - width / 2)).toBeLessThan(NEAR);
	expect(end).toBeGreaterThan(height + under - NEAR);
	return head;
}

describe("every real photo", () => {
	test("has its head measured", () => {
		expect(photos.length).toBeGreaterThan(300);
		expect(
			photos.filter(({ head }) => !head).map(({ player }) => player),
		).toEqual([]);
	});

	test.each(Object.entries(SLOTS))("is well framed in: %s", (_, slots) => {
		for (const slot of slots)
			for (const { player, head: measured } of photos) {
				if (!measured) continue;
				const head = expectWellFramed(measured, slot);
				// Air over the hair, unless the photo itself cuts it.
				if (measured.box[1] > 2)
					expect(head.top, player).toBeGreaterThan(0.04 * slot[1]);
				const share = Math.max(head.width / slot[0], head.height / slot[1]);
				// Nobody is a speck, and nobody is a face without a person.
				expect(share, player).toBeGreaterThan(0.55);
				expect(share, player).toBeLessThan(0.97);
			}
	});
});

describe("two rows of faces side by side", () => {
	test.each(SLOTS["clubs compared"] ?? [])(
		"hair does not make a face much smaller in %i×%i",
		(...slot) => {
			const heights = photos.flatMap(({ head }) => {
				const height = head && place(head, slot).head.height;
				return height ? [height] : [];
			});
			expect(Math.min(...heights) / Math.max(...heights)).toBeGreaterThan(0.78);
		},
	);
});

describe("any photo", () => {
	const heads = fc
		.record({
			width: fc.integer({ min: 40, max: 4000 }),
			height: fc.integer({ min: 40, max: 4000 }),
			parts: fc.tuple(
				...[0, 1, 2, 3, 4].map(() =>
					fc.double({ min: 0, max: 1, noNaN: true }),
				),
			),
		})
		.map(
			({
				width,
				height,
				parts: [x = 0, y = 0, w = 0, h = 0, e = 0],
			}): PhotoHead => {
				const left = Math.floor(x * width * 0.8);
				const top = Math.floor(y * height * 0.8);
				const tall = Math.max(1, Math.floor(h * (height - top)));
				return {
					image: [width, height],
					box: [left, top, Math.max(1, Math.floor(w * (width - left))), tall],
					end: top + tall + Math.floor(e * (height - top - tall)),
				};
			},
		)
		.filter(({ box: [, , w, h] }) => w > 8 && h > 8);
	const slots = fc.tuple(
		fc.integer({ min: 16, max: 1200 }),
		fc.integer({ min: 16, max: 1200 }),
	);

	test("keeps the whole head inside, in the middle, and reaches the bottom", async () => {
		await fc.assert(
			fc.property(heads, slots, (head, slot) => {
				expectWellFramed(head, slot);
			}),
		);
	});

	test("of a whole body is enlarged until its head is most of the slot", () => {
		const body: PhotoHead = {
			image: [600, 1200],
			box: [250, 40, 100, 140],
			end: 1200,
		};
		const { height } = place(body, [300, 300]).head;
		expect(height / 300).toBeCloseTo(0.6);
	});

	test("already cut at the top of the photo touches the top, without air", () => {
		const cut: PhotoHead = {
			image: [784, 621],
			box: [200, 0, 380, 440],
			end: 621,
		};
		expect(Math.abs(place(cut, [64, 80]).top)).toBeLessThan(NEAR);
		// In a narrow slot that edge is in sight: it fades out.
		expect(framing(cut).maskImage).toContain("(transparent");
		const whole: PhotoHead = { ...cut, box: [200, 20, 380, 420] };
		expect(framing(whole).maskImage).not.toContain("(transparent");
	});

	test("fades out at its sides, in sight in a wide slot", () => {
		for (const { head } of photos)
			expect(head && framing(head).maskImage).toContain(
				"linear-gradient(to right, transparent, black 4%, black 96%, transparent)",
			);
	});
});

describe("the drawing of someone without a photo", () => {
	/** The slots where it can be: in the others, their crest stands for them. */
	const places = [
		"club poster",
		"club coach and substitutes",
		"clubs compared",
		"player card",
		"two player cards",
		"finances",
	];

	test.each(
		places.flatMap((name) =>
			(SLOTS[name] ?? []).map((slot) => [name, ...slot]),
		),
	)("keeps its head and its crest whole in: %s, %i×%i", (_, ...slot) => {
		const [width, height] = slot as unknown as Slot;
		// As the svg does it: over the whole slot, from its top.
		const scale = Math.max(width / DRAWING.width, height / DRAWING.height);
		const head = { x: 108, y: 52, size: 124 };
		for (const { x, y, size } of [head, ...Object.values(DRAWING.crest)]) {
			const middle = DRAWING.width / 2;
			const reach = Math.max(middle - x, x + size - middle);
			expect(reach * scale).toBeLessThan(width / 2);
			expect((y + size) * scale).toBeLessThan(height);
		}
	});
});
