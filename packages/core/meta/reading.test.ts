import { ROLES, type Role } from "@rift-legends/contracts";
import { regionStylesSchema } from "@rift-legends/contracts/region-styles";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content";
import regionStyles from "../content/real/region-styles.json";
import { abs, max, min, roundHalfEven } from "../math/int";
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
const one: MetaState = {
	patch: 1,
	power: {
		...zero.power,
		mid: new Map([...zero.power.mid].map(([id, power]) => [id, STEP - power])),
	},
};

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

const template = champions[0] as (typeof champions)[number];
const neverChanged = patchZero([]).power;

const rating = fc.integer({ min: 0, max: 100 });
const seed = fc.integer({ min: 0, max: 0xffffffff });

describe("a reading is the power seen, the region's bias and an error (M18)", () => {
	const lec = regionStyleFor(styles, "LEC");

	it("adds the three parts, half way through a patch", () => {
		const three = ["a", "b", "c"].map((id, i) => ({
			...template,
			id,
			positions: [{ role: "mid" as const, tier: i ? "A" : "S+" } as const],
		}));
		const powers = (patch: number, b: number, c: number): MetaState => ({
			patch,
			power: {
				...patchZero([]).power,
				mid: new Map([
					["a", 90],
					["b", b],
					["c", c],
				]),
			},
		});
		const reading = metaReading(
			{
				...team,
				style: { champions: [{ champion: "b", role: "mid", bias: 3000 }] },
				practice: 2 * STEP,
			},
			{ current: powers(1, 40, 50), previous: powers(0, 50, 40) },
			three,
		);
		// From 40,000 to 35,000, half way; the notes give 0.3 and each game 0.1.
		expect(reading.progress).toBe(5000);
		expect(reading.champions.mid.get("b")).toEqual({
			seen: 37500,
			bias: 3000,
			error: -1878,
			steps: 38622,
		});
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
			expect(seen).toBe(from + roundHalfEven((to - from) * 3000, STEP));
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
			const errors = entries(reading)
				.map(({ error }) => error)
				.sort((a, b) => a - b);
			const [lowest = 0, highest = 0] = [errors[0], errors.at(-1)];
			expect(reading.amplitude).toBe(amplitude);
			expect(highest).toBeLessThanOrEqual(amplitude);
			expect(lowest).toBeGreaterThanOrEqual(-amplitude);
			expect(highest).toBeGreaterThan(amplitude * 0.9);
			expect(lowest).toBeLessThan(-amplitude * 0.9);
		}
	});

	it("never grows with better analysis, champion by champion", async () => {
		await fc.assert(
			fc.property(seed, rating, rating, (careerSeed, a, b) => {
				const errors = (analysis: number) =>
					entries(read({ careerSeed, analysis })).map(({ error }) => error);
				const worse = errors(min(a, b));
				for (const [i, error] of errors(max(a, b)).entries()) {
					expect(abs(error)).toBeLessThanOrEqual(abs(worse[i] ?? 0));
				}
			}),
			{ numRuns: 25 },
		);
	});

	it("is the same all the patch: practice does not draw it again", () => {
		const errors = (practice: number) =>
			entries(read({ practice }, one, zero)).map(({ error }) => error);
		expect(errors(3 * STEP)).toEqual(errors(0));
	});

	it("stays from one patch to the next while the power does", () => {
		const next = { ...zero, patch: 1 };
		for (const practice of [0, 20 * STEP])
			expect(read({ practice }, next, zero).champions).toEqual(
				read({ practice }).champions,
			);
	});

	it("is drawn again only where a patch changes the champion, and then stays", () => {
		const changedIn = (azir: number) => ({
			...neverChanged,
			mid: new Map([["Azir", azir]]),
		});
		const errors = (patch: number, lastChange: MetaState["lastChange"]) =>
			new Map(
				entries(
					metaReading(
						team,
						{ current: { ...zero, patch, lastChange }, previous: zero },
						champions,
					),
				).map(({ role, champion, error }) => [`${role} ${champion}`, error]),
			);
		const before = errors(0, undefined);
		const after = errors(1, changedIn(1));
		expect([...after].filter(([key, e]) => e !== before.get(key))).toEqual([
			["mid Azir", after.get("mid Azir")],
		]);
		expect(errors(4, changedIn(1))).toEqual(after);
		expect(errors(4, changedIn(4))).not.toEqual(after);
	});

	it("draws each role of a champion on its own", () => {
		// Tied draws would repeat a handful of offsets between two roles.
		const offsets: number[] = [];
		for (let careerSeed = 0; careerSeed < 40; careerSeed++) {
			const reading = read({ careerSeed, analysis: 0 });
			for (const { id, positions } of champions) {
				const [first, second] = positions.map(
					({ role }) => reading.champions[role].get(id)?.error ?? 0,
				);
				if (first === undefined || second === undefined) continue;
				offsets.push((first - second + 2 * STEP + 1) % (2 * STEP + 1));
			}
		}
		expect(offsets.length).toBeGreaterThan(1000);
		expect(new Set(offsets).size).toBeGreaterThan(offsets.length / 2);
	});

	it("draws the same error on every machine and version", () => {
		const { mid, support } = read({ analysis: 0 }).champions;
		expect([mid.get("Azir")?.error, support.get("Bard")?.error]).toEqual([
			8393, -5495,
		]);
	});

	it("changes with the career, the team, the champion and the role", () => {
		const errors = (reading: ReturnType<typeof read>) =>
			entries(reading).map(({ error }) => error);
		const base = errors(read());
		expect(errors(read({ careerSeed: 8 }))).not.toEqual(base);
		expect(errors(read({ team: "GEN" }))).not.toEqual(base);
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

	it("grows with practice, faster with better analysis, and stops at 1", async () => {
		const practice = fc.integer({ min: 0, max: 40 * STEP });
		await fc.assert(
			fc.property(rating, rating, practice, practice, (a, b, done, more) => {
				const [low, high] = [min(a, b), max(a, b)];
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

	it("separates two regions with the same staff", () => {
		const lck = tiersFrom(read({ style: regionStyleFor(styles, "LCK") }));
		const lec = tiersFrom(read({ style: regionStyleFor(styles, "LEC") }));
		expect(lck).not.toEqual(lec);
	});
});
