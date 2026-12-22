import { type AiContent, ROLES, type Role } from "@rift-legends/contracts";
import { regionStylesSchema } from "@rift-legends/contracts/region-styles";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content";
import regionStyles from "../content/real/region-styles.json";
import { type MetaState, metaTiers, patchZero } from "./power";
import {
	type MetaReader,
	metaReading,
	readingProgress,
	readTiers,
} from "./reading";
import { NEUTRAL_STYLE, regionStyleFor } from "./region-style";
import { tierSteps } from "./tier-steps";
import { tierCounts } from "./tiers";

// Plan 18, M18 to M23: how each team reads the meta.

const STEP = 10000;
const { champions } = loadRealContent().draft;
const styles = regionStylesSchema.parse(regionStyles);
const zero = patchZero(champions);

/** The next patch: the mid laners' power turned upside down. */
function midUpsideDown(): MetaState {
	const ids = [...zero.power.mid.keys()];
	const values = [...zero.power.mid.values()];
	const order = ids.map((_, i) => i).sort((a, b) => valueAt(a) - valueAt(b));
	function valueAt(i: number) {
		return values[i] ?? 0;
	}
	const mid = new Map(
		order.map((from, i) => [
			ids[from] ?? "",
			valueAt(order[order.length - 1 - i] ?? 0),
		]),
	);
	return { patch: 1, power: { ...zero.power, mid } };
}
const one = midUpsideDown();

const team: MetaReader = {
	careerSeed: 7,
	team: "T1",
	style: NEUTRAL_STYLE,
	analysis: 50,
	practice: 0,
};
const read = (
	reader: Partial<MetaReader> = {},
	meta: MetaState = zero,
	previous?: MetaState,
) =>
	metaReading({ ...team, ...reader }, { current: meta, previous }, champions);

const entries = (reading: ReturnType<typeof read>) =>
	ROLES.flatMap((role) =>
		[...reading.champions[role]].map(([champion, parts]) => ({
			role,
			champion,
			...parts,
		})),
	);
const midSteps = ({ power }: MetaState) =>
	tierSteps(power.mid, tierCounts(power.mid.size));
const seenIn = (reading: ReturnType<typeof read>, role: Role) =>
	new Map([...reading.champions[role]].map(([id, { seen }]) => [id, seen]));

const rating = fc.integer({ min: 0, max: 100 });
const seed = fc.integer({ min: 0, max: 0xffffffff });

describe("a reading is the power seen, the region's bias and an error (M18)", () => {
	const lec = regionStyleFor(styles, "LEC");

	it("adds the three parts of every champion", () => {
		const parts = entries(read({ style: lec }));
		expect(parts).toHaveLength(
			champions.reduce((sum, { positions }) => sum + positions.length, 0),
		);
		for (const { seen, bias, error, steps } of parts)
			expect(steps).toBe(seen + bias + error);
	});

	it("takes the bias from the region's style, whatever the staff", () => {
		for (const analysis of [0, 100]) {
			const reading = read({ style: lec, analysis });
			const biased = entries(reading).filter(({ bias }) => bias !== 0);
			expect(biased).toHaveLength(lec.champions.length);
			for (const { champion, role, bias } of lec.champions)
				expect(reading.champions[role].get(champion)?.bias).toBe(bias);
		}
		expect(entries(read()).every(({ bias }) => bias === 0)).toBe(true);
	});

	it("never takes a bias past one tier", () => {
		const style = {
			...NEUTRAL_STYLE,
			champions: [
				{ champion: "Azir", role: "mid" as const, bias: 25000 },
				{ champion: "Syndra", role: "mid" as const, bias: -25000 },
			],
		};
		const { mid } = read({ style }).champions;
		expect(mid.get("Azir")?.bias).toBe(STEP);
		expect(mid.get("Syndra")?.bias).toBe(-STEP);
	});

	it("ignores a style for a champion out of the content", () => {
		const style = {
			...NEUTRAL_STYLE,
			champions: [{ champion: "Nobody", role: "mid" as const, bias: 5000 }],
		};
		expect(read({ style })).toEqual(read());
	});

	it("sees the previous patch with no progress and the new one with all", () => {
		const reading = (practice: number) =>
			seenIn(read({ practice }, one, zero), "mid");
		expect(reading(100 * STEP)).toEqual(midSteps(one));
		const [before, after] = [midSteps(zero), midSteps(one)];
		// The notes alone: 30 % of the way.
		for (const [id, seen] of reading(0)) {
			const [from, to] = [before.get(id) ?? 0, after.get(id) ?? 0];
			expect(Math.abs(seen - (from + (to - from) * 0.3))).toBeLessThanOrEqual(
				0.5,
			);
		}
	});

	it("sees a career's first patch whole", () => {
		const reading = read();
		expect(reading.progress).toBe(STEP);
		expect(seenIn(reading, "mid")).toEqual(midSteps(zero));
	});
});

describe("the staff's error (M19, M21)", () => {
	it("spreads over one tier at analysis 0 and a quarter at 100", () => {
		for (const [analysis, amplitude] of [
			[0, 10000],
			[50, 6250],
			[100, 2500],
		] as const) {
			const reading = read({ analysis });
			const errors = entries(reading).map(({ error }) => error);
			expect(reading.amplitude).toBe(amplitude);
			expect(Math.max(...errors)).toBeLessThanOrEqual(amplitude);
			expect(Math.min(...errors)).toBeGreaterThanOrEqual(-amplitude);
			expect(Math.max(...errors)).toBeGreaterThan(amplitude * 0.9);
			expect(Math.min(...errors)).toBeLessThan(-amplitude * 0.9);
		}
	});

	it("never grows with better analysis, champion by champion", () => {
		fc.assert(
			fc.property(seed, rating, rating, (careerSeed, a, b) => {
				const errors = (analysis: number) =>
					entries(read({ careerSeed, analysis })).map(({ error }) => error);
				const worse = errors(Math.min(a, b));
				for (const [i, error] of errors(Math.max(a, b)).entries()) {
					expect(Math.abs(error)).toBeLessThanOrEqual(Math.abs(worse[i] ?? 0));
				}
			}),
			{ numRuns: 25 },
		);
	});

	it("is the same all the patch: practice does not draw it again", () => {
		const errors = (practice: number) =>
			entries(read({ practice }, one, zero)).map(({ error }) => error);
		expect(errors(3 * STEP)).toEqual(errors(0));
		expect(read()).toEqual(read());
	});

	it("changes with the career, the team, the patch, the champion and the role", () => {
		const errors = (reading: ReturnType<typeof read>) =>
			entries(reading).map(({ error }) => error);
		const base = errors(read());
		expect(errors(read({ careerSeed: 8 }))).not.toEqual(base);
		expect(errors(read({ team: "GEN" }))).not.toEqual(base);
		expect(errors(read({}, { ...zero, patch: 1 }))).not.toEqual(base);
		// Hardly any two of the champions and roles share a draw.
		expect(new Set(base).size).toBeGreaterThan(base.length * 0.9);
		const flex = champions.find(({ positions }) => positions.length > 1);
		const drawn = entries(read()).filter(
			({ champion }) => champion === flex?.id,
		);
		expect(new Set(drawn.map(({ error }) => error)).size).toBe(drawn.length);
	});
});

describe("progress through a patch (M20)", () => {
	it("starts at 30 % and takes the average staff to 80 % in five games", () => {
		expect(readingProgress(50, 0)).toBe(3000);
		expect(readingProgress(50, 5 * STEP)).toBe(8000);
		expect(readingProgress(0, 5 * STEP)).toBe(5500);
		expect(readingProgress(100, 5 * STEP)).toBe(STEP);
	});

	it("grows with practice, faster with better analysis, and stops at 1", () => {
		const practice = fc.integer({ min: 0, max: 40 * STEP });
		fc.assert(
			fc.property(rating, rating, practice, practice, (a, b, done, more) => {
				const [low, high] = [Math.min(a, b), Math.max(a, b)];
				const progress = readingProgress(low, done);
				expect(readingProgress(low, done + more)).toBeGreaterThanOrEqual(
					progress,
				);
				expect(readingProgress(high, done)).toBeGreaterThanOrEqual(progress);
				expect(readingProgress(high, done + more)).toBeLessThanOrEqual(STEP);
			}),
		);
	});
});

describe("the tier list of the staff (M23)", () => {
	const tiersFrom = (reading: ReturnType<typeof read>) =>
		readTiers(reading, champions);

	it("shares the reading into the same slots as the true tiers", () => {
		const truth = metaTiers(zero, champions);
		const lpl = tiersFrom(
			read({ style: regionStyleFor(styles, "LPL"), analysis: 0 }),
		);
		expect(lpl).not.toEqual(truth);
		for (const role of ROLES)
			expect([...lpl[role].values()].sort()).toEqual(
				[...truth[role].values()].sort(),
			);
	});

	it("follows the reading, not the true power", () => {
		const reading = read({ analysis: 0 });
		for (const role of ROLES) {
			const steps = [...tiersFrom(reading)[role].keys()].map(
				(id) => reading.champions[role].get(id)?.steps ?? 0,
			);
			expect(steps).toEqual([...steps].sort((a, b) => b - a));
		}
	});

	it("says nothing but the tier of each champion", () => {
		const names: AiContent["champions"][number]["positions"][number]["tier"][] =
			["S+", "S", "A", "B", "C", "D"];
		for (const tiers of Object.values(tiersFrom(read())))
			for (const tier of tiers.values()) expect(names).toContain(tier);
	});

	it("separates two regions with the same staff", () => {
		const lck = tiersFrom(read({ style: regionStyleFor(styles, "LCK") }));
		const lec = tiersFrom(read({ style: regionStyleFor(styles, "LEC") }));
		expect(lck).not.toEqual(lec);
	});
});
