import * as fc from "fast-check";
import { expect, it } from "vitest";
import { highestFirst } from "./heap";

it("gives the indices from the highest key down", async () => {
	await fc.assert(
		fc.property(fc.array(fc.integer({ min: -50, max: 50 })), (keys) => {
			const next = highestFirst(keys);
			const taken: number[] = [];
			for (let i = next(); i !== undefined; i = next()) taken.push(i);
			expect([...taken].sort((a, b) => a - b)).toEqual(keys.map((_, i) => i));
			expect(taken.map((i) => keys[i])).toEqual(
				[...keys].sort((a, b) => b - a),
			);
		}),
	);
});

it("only gives the indices it is asked for", () => {
	const next = highestFirst([5, 9, 1, 7], [0, 2, 3]);
	expect([next(), next(), next(), next()]).toEqual([3, 0, 2, undefined]);
});
