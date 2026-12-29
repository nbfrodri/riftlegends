import { SOLOQ_REGIONS } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import { allNicks, drawRegenNick, nickKey, regenNicks } from "./nick";
import { REGEN_WORDS } from "./regen-nick-fragments";

// Plan 16, N1 and N2, for the regens: each region draws from its own nicks, so
// a batch never depends on the ones of another region.

const seeds = fc.integer({ min: 0, max: 0xffffffff });
const regions = fc.constantFrom(...SOLOQ_REGIONS);

describe("the nicks of the regens (N1)", () => {
	it("are 3 to 9 ASCII letters, with room for a numeral, each of one region and none of a manager", () => {
		const nicks = SOLOQ_REGIONS.flatMap((region) => regenNicks(region));
		for (const nick of nicks) expect(nick).toMatch(/^[A-Za-z]{3,9}$/);
		const keys = new Set([...nicks, ...allNicks()].map(nickKey));
		expect(keys.size).toBe(nicks.length + allNicks().length);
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

	it("take a numeral once the region has given them all, still their own", () => {
		const own = regenNicks("CN");
		const taken = new Set(own.map(nickKey));
		const rng = createRng(1);
		for (const numeral of [2, 3]) {
			const numbered = new Set(own.map((base) => `${base}${numeral}`));
			for (let n = 0; n < 10; n++) {
				const nick = drawRegenNick(rng, "CN", taken);
				expect(nick).toMatch(/^[A-Za-z0-9]{3,12}$/);
				expect(numbered.has(nick)).toBe(true);
				expect(taken.has(nickKey(nick))).toBe(false);
				taken.add(nickKey(nick));
			}
			// Whoever had the rest of this numeral.
			for (const nick of numbered) taken.add(nickKey(nick));
		}
	});

	it("give the same numeral for the same stream, and never a real one", () => {
		const taken = new Set(regenNicks("CN").map(nickKey));
		const nick = drawRegenNick(createRng(5), "CN", taken);
		expect(drawRegenNick(createRng(5), "CN", taken)).toBe(nick);
		const real = new Set([...taken, nickKey(nick)]);
		expect(drawRegenNick(createRng(5), "CN", real)).not.toBe(nick);
	});
});

describe("short nicks and two-piece ones", () => {
	const short = (nick: string) => REGEN_WORDS.includes(nick);

	it("are half and half while the region has both", () => {
		const nicks = Array.from({ length: 4_000 }, (_, seed) =>
			drawRegenNick(createRng(seed), "EUW", new Set()),
		);
		const share = (nicks.filter(short).length * 100) / nicks.length;
		expect(share).toBeGreaterThan(47);
		expect(share).toBeLessThan(53);
	});

	it("are words of 3 to 7 letters, as many in each region", () => {
		for (const word of REGEN_WORDS) expect(word).toMatch(/^[A-Z][a-z]{2,6}$/);
		const counts = SOLOQ_REGIONS.map(
			(region) => regenNicks(region).filter(short).length,
		);
		expect(new Set(counts).size).toBe(1);
	});

	it("go on with two-piece ones once the region has no short ones left", () => {
		const taken = new Set(REGEN_WORDS.map(nickKey));
		for (let seed = 0; seed < 200; seed++) {
			const nick = drawRegenNick(createRng(seed), "BR", taken);
			expect(short(nick)).toBe(false);
			expect(nick).not.toMatch(/[0-9]/);
			expect(regenNicks("BR")).toContain(nick);
		}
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
