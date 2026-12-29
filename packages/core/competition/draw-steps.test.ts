import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import { type BracketDrawRules, drawBracket } from "./bracket-draw";
import {
	bracketBreaks,
	type DrawStep,
	groupBreaks,
	markRelaxed,
	type Placement,
	pairSteps,
	potSteps,
} from "./draw-steps";
import { drawStageGroup } from "./stage-draw";
import type { StageNode } from "./stage-model";

// Plan 33, D1 and D2: the ceremony order rebuilt from a saved draw (#711).

const SEED = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const SEEDS = Array.from({ length: 48 }, (_, i) => i * 7919 + 5);

const msi: BracketDrawRules = {
	tiers: [
		[1, 2],
		[3, 4],
		[5, 6],
		[7, 8],
	],
	meet: [
		[1, 4],
		[2, 3],
	],
	avoid: ["regionHalf"],
};
// Worlds quarters: 3-0 (1-2), 3-1 (3-5) and 3-2 (6-8).
const quarters: BracketDrawRules = {
	tiers: [
		[1, 2],
		[3, 4, 5],
		[6, 7, 8],
	],
	meet: [[1, 3]],
	avoid: [],
};

type Met = (a: string, b: string) => boolean;
const never: Met = () => false;
const field = (regions: readonly string[]) =>
	regions.map((region, index) => ({
		team: `t${index + 1}`,
		region,
		initialSeed: index + 1,
	}));

/** A saved bracket draw, as the stage keeps it, and its ceremony. */
function bracketCeremony(
	rules: BracketDrawRules,
	regions: readonly string[],
	seed: number,
	met: Met = never,
) {
	const teams = field(regions);
	const draw = drawBracket(rules, teams, met, createRng(seed));
	const tierOf = new Map(draw.tiers.map(({ team, tier }) => [team, tier]));
	const series = draw.pairs.map((teams, index) => ({
		id: `U1-${index + 1}`,
		teams,
	}));
	const destinations = series.map(({ id }) => ({ id, size: 2 }));
	const regionOf = new Map(teams.map(({ team, region }) => [team, region]));
	const steps = markRelaxed(
		pairSteps(tierOf, rules.meet, series),
		destinations,
		draw.relaxed,
		bracketBreaks(regionOf, met),
	);
	return { draw, tierOf, series, destinations, steps };
}

const groupNode = {
	ref: { competition: "first-stand", stage: "groupA" },
	stage: {
		id: "groupA",
		entrants: { kind: "fixed", teams: [], group: { index: 1, count: 2 } },
		play: { type: "doubleElim", size: 4 },
		draw: { pots: 4, avoidSameLeague: true },
	},
	competitionIndex: 0,
	stageIndex: 0,
	tiebreak: [],
	bracket: undefined,
} as unknown as StageNode;

/** A saved First Stand draw (two groups of four by four pots) and its ceremony. */
function groupCeremony(leagues: readonly string[], seed: number) {
	const teams = leagues.map((league, index) => ({
		team: `t${index + 1}`,
		league,
		region: league,
	}));
	const groups = [1, 2].map((index) => {
		const drawn = drawStageGroup(
			groupNode,
			teams,
			{ index, count: 2 },
			seed,
			2026,
		);
		return {
			id: `group${index}`,
			teams: drawn.entrants.map(({ team }) => team),
			relaxed: drawn.relaxed,
		};
	});
	const pots = [0, 2, 4, 6].map((start) =>
		teams.slice(start, start + 2).map(({ team }) => team),
	);
	const destinations = groups.map(({ id }) => ({ id, size: 4 }));
	const relaxed = groups[0]?.relaxed ?? [];
	const steps = markRelaxed(
		potSteps(pots, groups),
		destinations,
		relaxed,
		groupBreaks(new Map(teams.map((entry) => [entry.team, entry]))),
	);
	return { groups, pots, destinations, relaxed, steps };
}

/** Where every team stands after the first `count` steps. */
function layoutAfter(
	steps: readonly Placement[],
	destinations: readonly { id: string; size: number }[],
	count = steps.length,
) {
	const layout = new Map(
		destinations.map(({ id, size }) => [
			id,
			Array<string | undefined>(size).fill(undefined),
		]),
	);
	for (const { team, destination, slot } of steps.slice(0, count)) {
		const row = layout.get(destination);
		if (!row || row[slot] !== undefined)
			throw new Error(`Slot ${destination}/${slot} taken`);
		row[slot] = team;
	}
	return [...layout.values()];
}

/** Each team once, from its own origin, into a free slot. */
function expectOnePlacementEach(
	steps: readonly Placement[],
	origins: readonly (readonly string[])[],
	destinations: readonly { id: string; size: number }[],
) {
	const teams = steps.map(({ team }) => team);
	expect(new Set(teams).size).toBe(teams.length);
	expect(teams.length).toBe(origins.flat().length);
	for (const { team, origin } of steps)
		expect(origins[origin - 1]).toContain(team);
	expect(() => layoutAfter(steps, destinations)).not.toThrow();
}

// An oracle of its own for D2, apart from the code under test.
function breaksBracket(
	rule: string,
	line: readonly (string | undefined)[],
	regionOf: ReadonlyMap<string, string>,
	met: Met,
) {
	const half = line.length / 2;
	return line.some((a, i) =>
		line.some((b, j) => {
			if (!a || !b || j <= i) return false;
			if (rule === "regionHalf")
				return (
					line.length >= 4 &&
					i < half === j < half &&
					regionOf.get(a) === regionOf.get(b)
				);
			if (j !== i + 1 || i % 2) return false;
			return rule === "region"
				? regionOf.get(a) === regionOf.get(b)
				: met(a, b);
		}),
	);
}

/** Every relaxed rule once, on the step whose placement breaks it first. */
function expectRelaxedOnItsStep(
	steps: readonly DrawStep[],
	destinations: readonly { id: string; size: number }[],
	relaxed: readonly string[],
	breaks: (rule: string, layout: (string | undefined)[][]) => boolean,
) {
	const marked = steps.flatMap(({ relaxed = [] }) => relaxed);
	expect([...marked].sort()).toEqual([...relaxed].sort());
	steps.forEach(({ relaxed: rules = [] }, index) => {
		for (const rule of rules) {
			expect(breaks(rule, layoutAfter(steps, destinations, index + 1))).toBe(
				true,
			);
			expect(breaks(rule, layoutAfter(steps, destinations, index))).toBe(false);
		}
	});
}

const sizes = fc.constantFrom(4, 8, 16);
const bracketCase = sizes.chain((n) =>
	fc.record({
		n: fc.constant(n),
		regions: fc.array(fc.constantFrom("A", "B", "C"), {
			minLength: n,
			maxLength: n,
		}),
		met: fc.array(fc.boolean(), { minLength: n * n, maxLength: n * n }),
		paired: fc.boolean(),
		avoid: fc.shuffledSubarray(["regionHalf", "region", "rematch"] as const),
		seed: SEED,
	}),
);
const rulesFor = (
	n: number,
	paired: boolean,
	avoid: BracketDrawRules["avoid"],
) => {
	const places = Array.from({ length: n }, (_, i) => i + 1);
	const quarter = n / 4;
	return paired
		? {
				tiers: [0, 1, 2, 3].map((t) =>
					places.slice(t * quarter, (t + 1) * quarter),
				),
				meet: [
					[1, 4],
					[2, 3],
				] as [number, number][],
				avoid,
			}
		: { tiers: [places], meet: [], avoid };
};
const metFrom = (n: number, table: readonly boolean[]): Met => {
	const index = (team: string) => Number(team.slice(1)) - 1;
	return (a, b) => {
		const [x, y] = [index(a), index(b)].sort((p, q) => p - q) as [
			number,
			number,
		];
		return table[x * n + y] ?? false;
	};
};

describe("bracket ceremony", () => {
	it("SV2 and SV3: the last step leaves the saved pairs; each team once, from its tier, into a free slot", async () => {
		await fc.assert(
			fc.property(bracketCase, ({ n, regions, met, paired, avoid, seed }) => {
				const rules = rulesFor(n, paired, avoid);
				const ceremony = bracketCeremony(rules, regions, seed, metFrom(n, met));
				expect(layoutAfter(ceremony.steps, ceremony.destinations)).toEqual(
					ceremony.draw.pairs,
				);
				const byTier = rules.tiers.map((_, t) =>
					[...ceremony.tierOf]
						.filter(([, tier]) => tier === t + 1)
						.map(([team]) => team),
				);
				expectOnePlacementEach(ceremony.steps, byTier, ceremony.destinations);
			}),
			{ numRuns: 150 },
		);
	});

	it("SV4: the same saved draw gives the same steps", () => {
		const regions = ["LCK", "LPL", "LEC", "LCS", "LCP", "CBLOL", "LCK", "LPL"];
		for (const seed of SEEDS.slice(0, 8))
			expect(bracketCeremony(msi, regions, seed).steps).toEqual(
				bracketCeremony(msi, regions, seed).steps,
			);
	});

	it("SV5: MSI draws the 1 against 4 series before the 2 against 3, in bracket order", () => {
		const regions = ["LPL", "LEC", "LCK", "LCS", "LCP", "CBLOL", "LPL", "LCK"];
		for (const seed of SEEDS) {
			const { steps, series } = bracketCeremony(msi, regions, seed);
			expect(steps.map(({ origin }) => origin)).toEqual([
				1, 4, 1, 4, 2, 3, 2, 3,
			]);
			const order = steps.map(({ destination }) =>
				series.findIndex(({ id }) => id === destination),
			);
			// Two steps per series, and series of the same crossing in bracket order.
			expect(order[0]).toBe(order[1]);
			expect(order[2]).toBe(order[3]);
			expect(order[0]).toBeLessThan(order[2] as number);
			expect(order[4]).toBeLessThan(order[6] as number);
		}
	});

	it("SV5: Worlds quarters draw the 3-0 against 3-2 series first, then the rest in bracket order", () => {
		const regions = ["LCK", "LPL", "LCK", "LPL", "LEC", "LCK", "LPL", "LEC"];
		for (const seed of SEEDS) {
			const { steps, series, tierOf } = bracketCeremony(
				quarters,
				regions,
				seed,
			);
			expect(steps.slice(0, 4).map(({ origin }) => origin)).toEqual([
				1, 3, 1, 3,
			]);
			const rest = steps.slice(4);
			const ids = rest.map(({ destination }) => destination);
			const expected = series
				.map(({ id }) => id)
				.filter((id) => ids.includes(id));
			expect([ids[0], ids[2]]).toEqual(expected);
			expect(rest.map(({ slot }) => slot)).toEqual([0, 1, 0, 1]);
			for (const step of steps) expect(step.origin).toBe(tierOf.get(step.team));
		}
	});

	it("SV9: each relaxed rule goes on one step, the first one whose placement breaks it", async () => {
		await fc.assert(
			fc.property(bracketCase, ({ n, regions, met, paired, avoid, seed }) => {
				const matrix = metFrom(n, met);
				const crowded = regions.map((region, i) => (i % 3 ? "A" : region));
				const ceremony = bracketCeremony(
					rulesFor(n, paired, avoid),
					crowded,
					seed,
					matrix,
				);
				const regionOf = new Map(
					crowded.map((region, i) => [`t${i + 1}`, region]),
				);
				expectRelaxedOnItsStep(
					ceremony.steps,
					ceremony.destinations,
					ceremony.draw.relaxed,
					(rule, layout) =>
						breaksBracket(rule, layout.flat(), regionOf, matrix),
				);
			}),
			{ numRuns: 150 },
		);
	});

	it("SV9: three teams of one region in a bracket of four break regionHalf on one step", () => {
		const rules: BracketDrawRules = {
			tiers: [
				[1, 2],
				[3, 4],
			],
			meet: [[1, 2]],
			avoid: ["regionHalf"],
		};
		for (const seed of SEEDS) {
			const { steps, draw } = bracketCeremony(
				rules,
				["LCK", "LCK", "LPL", "LCK"],
				seed,
			);
			expect(draw.relaxed).toEqual(["regionHalf"]);
			expect(steps.filter(({ relaxed }) => relaxed)).toHaveLength(1);
			expect(steps.flatMap(({ relaxed = [] }) => relaxed)).toEqual([
				"regionHalf",
			]);
		}
	});

	it("SV9: without relaxed rules no step carries one", () => {
		const regions = ["LPL", "LEC", "LCK", "LCS", "LCP", "CBLOL", "LPL", "LCK"];
		for (const seed of SEEDS) {
			const { steps, draw } = bracketCeremony(msi, regions, seed);
			expect(draw.relaxed).toEqual([]);
			expect(steps.some((step) => "relaxed" in step)).toBe(false);
		}
	});
});

describe("group ceremony", () => {
	const leagues = fc.array(fc.constantFrom("LCK", "LPL", "LEC", "LCS", "LCP"), {
		minLength: 8,
		maxLength: 8,
	});

	it("SV2 and SV3: the last step leaves the saved groups; each team once, from its pot", async () => {
		await fc.assert(
			fc.property(leagues, SEED, (field, seed) => {
				const { steps, groups, pots, destinations } = groupCeremony(
					field,
					seed,
				);
				expect(layoutAfter(steps, destinations)).toEqual(
					groups.map(({ teams }) => teams),
				);
				expectOnePlacementEach(steps, pots, destinations);
			}),
			{ numRuns: 150 },
		);
	});

	it("SV5: pot by pot, group A before group B", () => {
		const field = ["LPL", "LCK", "LEC", "LCS", "LCP", "CBLOL", "LCK", "LPL"];
		for (const seed of SEEDS) {
			const { steps } = groupCeremony(field, seed);
			expect(steps.map(({ origin }) => origin)).toEqual([
				1, 1, 2, 2, 3, 3, 4, 4,
			]);
			expect(steps.map(({ destination }) => destination)).toEqual(
				Array(4).fill(["group1", "group2"]).flat(),
			);
			expect(steps.map(({ slot }) => slot)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
		}
	});

	it("SV9: a league clash goes on the first step that puts two of a league together", async () => {
		const clash = (
			layout: (string | undefined)[][],
			league: (t: string) => string,
		) =>
			layout.some((group) => {
				const placed = group.filter((team) => team !== undefined);
				return new Set(placed.map(league)).size < placed.length;
			});
		await fc.assert(
			fc.property(leagues, SEED, (field, seed) => {
				const { steps, destinations, relaxed } = groupCeremony(field, seed);
				const league = (team: string) =>
					field[Number(team.slice(1)) - 1] as string;
				expectRelaxedOnItsStep(steps, destinations, relaxed, (_rule, layout) =>
					clash(layout, league),
				);
			}),
			{ numRuns: 150 },
		);
		// Three teams of one league in two groups: the clash cannot be avoided.
		const { relaxed, steps } = groupCeremony(
			["LCK", "LPL", "LCK", "LEC", "LCS", "LCK", "LCP", "CBLOL"],
			3,
		);
		expect(relaxed).toEqual(["league"]);
		expect(steps.flatMap(({ relaxed = [] }) => relaxed)).toEqual(["league"]);
	});
});

it("the team of the first tier of the crossing goes first, whatever its slot", () => {
	const tierOf = new Map([
		["a", 1],
		["b", 2],
		["c", 2],
		["d", 1],
		["e", 1],
	]);
	const steps = pairSteps(
		tierOf,
		[[1, 2]],
		[
			{ id: "other", teams: ["e", "x"] },
			{ id: "upright", teams: ["a", "b"] },
			{ id: "swapped", teams: ["c", "d"] },
		],
	);
	expect(steps.map(({ team, origin, slot }) => [team, origin, slot])).toEqual([
		["a", 1, 0],
		["b", 2, 1],
		["d", 1, 1],
		["c", 2, 0],
		["e", 1, 0],
		["x", 0, 1],
	]);
});
