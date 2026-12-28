import { SOLOQ_REGIONS } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import {
	allNicks,
	drawRegenNick,
	nickKey,
	REGEN_NICK_COUNT,
	regenNicks,
} from "./nick";

// Plan 16, N1 and N2, for the regens: each region draws from its own nicks, so
// a batch never depends on the ones of another region.

const seeds = fc.integer({ min: 0, max: 0xffffffff });
const regions = fc.constantFrom(...SOLOQ_REGIONS);

describe("the nicks of the regens (N1)", () => {
	it("are 3 to 12 ASCII letters, each of one region and none of a manager", () => {
		const nicks = SOLOQ_REGIONS.flatMap((region) => regenNicks(region));
		for (const nick of nicks) expect(nick).toMatch(/^[A-Za-z]{3,12}$/);
		const keys = new Set([...nicks, ...allNicks()].map(nickKey));
		expect(keys.size).toBe(nicks.length + allNicks().length);
		expect(nicks).toHaveLength(REGEN_NICK_COUNT * SOLOQ_REGIONS.length);
	});

	it("do not repeat over the 10,000 of a career", () => {
		const taken = new Set<string>();
		const rng = createRng(1690);
		for (let n = 0; n < 10_000; n++) {
			const region = SOLOQ_REGIONS[n % SOLOQ_REGIONS.length] ?? "KR";
			taken.add(nickKey(drawRegenNick(rng, region, taken)));
		}
		expect(taken.size).toBe(10_000);
	});

	it("run out with a RangeError, never with a repeated one", () => {
		const taken = new Set(regenNicks("BR").map(nickKey));
		expect(() => drawRegenNick(createRng(1), "BR", taken)).toThrow(RangeError);
	});
});

describe("a real nick among the regens' (N2)", () => {
	it("is discarded, whatever its case or symbols, and another one drawn", async () => {
		await fc.assert(
			fc.property(seeds, regions, (seed, region) => {
				const first = drawRegenNick(createRng(seed), region, new Set());
				const real = new Set([nickKey(`${first.toUpperCase()} .`)]);
				const again = drawRegenNick(createRng(seed), region, real);
				expect(nickKey(again)).not.toBe(nickKey(first));
				expect(regenNicks(region)).toContain(again);
			}),
			{ numRuns: 30 },
		);
	});
});
