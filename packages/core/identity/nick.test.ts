import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import { drawNick, NICK_COUNT, nickKey } from "./nick";

// Plan 16, N1 and N2, shared by the AI managers of plan 52 (G3, #1758): a
// nick from invented fragments, 3 to 12 ASCII characters, never one taken,
// real ones included, whatever their case or symbols.

const seeds = fc.integer({ min: 0, max: 0xffffffff });

/** `count` nicks of one stream, each taken before the next. */
function drawMany(seed: number, count: number, taken = new Set<string>()) {
	const rng = createRng(seed);
	const nicks: string[] = [];
	for (let n = 0; n < count; n++) {
		const nick = drawNick(rng, taken);
		taken.add(nickKey(nick));
		nicks.push(nick);
	}
	return nicks;
}

describe("a generated nick (N1)", () => {
	it("is 3 to 12 ASCII letters and digits, never one taken", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				const nicks = drawMany(seed, 300);
				for (const nick of nicks) expect(nick).toMatch(/^[A-Za-z0-9]{3,12}$/);
				expect(new Set(nicks.map(nickKey)).size).toBe(nicks.length);
			}),
			{ numRuns: 20 },
		);
	});

	it("is the same for the same stream", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				expect(drawMany(seed, 20)).toEqual(drawMany(seed, 20));
			}),
			{ numRuns: 20 },
		);
	});

	it("can be every nick of the generator, and no more", () => {
		const nicks = drawMany(5, NICK_COUNT);
		expect(new Set(nicks.map(nickKey)).size).toBe(NICK_COUNT);
		const taken = new Set(nicks.map(nickKey));
		expect(() => drawNick(createRng(5), taken)).toThrow(RangeError);
	});
});

describe("a real nick (N2)", () => {
	it("is the same whatever its case, spaces or symbols", () => {
		expect(nickKey("Fa-K.er ")).toBe(nickKey("faker"));
		expect(nickKey("Kim_Jeong")).toBe("kimjeong");
	});

	it("is never drawn: the stream draws another one", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				const [first = ""] = drawMany(seed, 1);
				const real = new Set([nickKey(`${first.toUpperCase()}.`)]);
				const [again = ""] = drawMany(seed, 1, real);
				expect(nickKey(again)).not.toBe(nickKey(first));
			}),
			{ numRuns: 20 },
		);
	});
});
