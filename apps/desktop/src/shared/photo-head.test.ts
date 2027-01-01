import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { hasBackground, headIn, withHead } from "./photo-head";

const url = "rift-asset://photos/players/faker.png";
const head: PhotoHead = {
	image: [784, 621],
	box: [200, 20, 380, 440],
	end: 610,
};

test("a photo's address carries where the head is", async () => {
	const side = fc.integer({ min: 1, max: 5000 });
	await fc.assert(
		fc.property(side, side, side, side, (x, y, width, height) => {
			const any: PhotoHead = {
				image: [x + width, y + height],
				box: [x, y, width, height],
				end: y + height,
			};
			expect(headIn(withHead(url, any))).toEqual(any);
		}),
	);
});

test.each([
	[
		"with the person ending over the chin",
		`${url}#xywh=0,0,9,9&size=20,20&end=5`,
	],
	["without one", url],
	[
		"with a box out of the image",
		`${url}#xywh=700,20,380,440&size=784,621&end=610`,
	],
	["with an empty box", `${url}#xywh=0,0,0,0&size=784,621&end=621`],
	["with something else", `${url}#t=3`],
])("an address %s has no head", (_, address) => {
	expect(headIn(address)).toBeUndefined();
});

test("a photo nobody measured keeps its plain address", () => {
	expect(withHead(url, undefined)).toBe(url);
	expect(withHead(url, head)).toBe(
		`${url}#xywh=200,20,380,440&size=784,621&end=610`,
	);
});

test("a photo with a background says so, and its head stays the same", () => {
	const portrait = withHead(url, head, true);
	expect(hasBackground(portrait)).toBe(true);
	expect(headIn(portrait)).toEqual(head);
	expect(hasBackground(withHead(url, head))).toBe(false);
	expect(hasBackground(url)).toBe(false);
});
