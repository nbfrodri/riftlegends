import * as fc from "fast-check";
import { expect, it } from "vitest";
import { contentVersionOf } from "./version";

/** The hash written with BigInt: the versions of saved careers come from it. */
function reference(json: string) {
	let hash = 2166136261n;
	for (let i = 0; i < json.length; i++)
		for (const byte of [json.charCodeAt(i) & 255, json.charCodeAt(i) >>> 8])
			hash = ((hash ^ BigInt(byte)) * 16877619n) & 0xffffffffn;
	return Number(hash);
}

it("gives every text the version it has always had", async () => {
	await fc.assert(
		fc.property(fc.string({ unit: "binary" }), (text) => {
			expect(contentVersionOf({ text })).toBe(
				reference(`{"text":${JSON.stringify(text)}}`),
			);
		}),
	);
});
