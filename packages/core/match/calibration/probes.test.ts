import { describe, expect, it } from "vitest";
import { matchupProbes } from "./knowledge";
import {
	lanePressureOf,
	lanePressureParts,
	lanePressureProbes,
} from "./lane-pressure";
import { pressureProbes, pressureSample, pressureSetups } from "./pressure";
import { scenario } from "./scenarios";
import {
	skirmishingOf,
	skirmishingParts,
	skirmishingProbes,
} from "./skirmishing";

// The paired probes of K30–K33 play each seed twice, changing only one
// attribute of one player of team `a`. These tests check the pairing on a few
// seeds: equal values give equal games, and swapping the two values only flips
// the sign of what the probe measures.

const PAIRS = 3;

/** A difference of two percentages: within ±100 points. */
const expectPoints = (points: number) => {
	expect(points).toBeGreaterThanOrEqual(-100);
	expect(points).toBeLessThanOrEqual(100);
};

describe("matchupProbes (K32)", () => {
	const forward = () => matchupProbes(PAIRS, 300, 40, 80);
	const backward = () => matchupProbes(PAIRS, 300, 80, 40);

	it("plays the same game twice when both knowledge values are equal", () => {
		expect(matchupProbes(PAIRS, 300, 60, 60)).toEqual({
			gain: 0,
			same: PAIRS,
		});
	});

	it("changes some games when the mid's knowledge changes", () => {
		expect(forward().same).toBeLessThan(PAIRS);
	});

	it("measures the gain of the high value: swapping the values flips its sign", () => {
		expect(backward().gain).toBeCloseTo(-forward().gain, 9);
		expect(backward().same).toBe(forward().same);
		expectPoints(forward().gain);
	});

	it("is a function of its arguments", () => {
		expect(matchupProbes(PAIRS, 300, 40, 80)).toEqual(forward());
	});

	it("uses the matchup: with no matchup value the games are others", () => {
		const plain = matchupProbes(PAIRS, 0, 40, 80);
		expect(plain.same).toBeLessThanOrEqual(PAIRS);
		expect(plain).not.toEqual(forward());
	});
});

describe("lanePressureProbes (K31)", () => {
	const forward = () => lanePressureProbes(PAIRS, 40, 80);
	const backward = () => lanePressureProbes(PAIRS, 80, 40);

	it("plays the same game twice when both pressure values are equal", () => {
		// A pair with a roam before the first mid lane is left out (E6).
		const { compared, ...rest } = lanePressureProbes(PAIRS, 60, 60);
		expect(compared).toBeLessThanOrEqual(PAIRS);
		expect(rest).toEqual({ gold: 0, gain: 0, sameFirst: compared });
	});

	it("gives the mid more gold at minute 14 with more pressure", () => {
		expect(lanePressureProbes(PAIRS, 0, 100).gold).toBeGreaterThan(0);
	});

	it("measures the high value against the low one: swapping them flips the sign", () => {
		expect(backward().gold).toBeCloseTo(-forward().gold, 9);
		expect(backward().gain).toBeCloseTo(-forward().gain, 9);
		expect(backward().sameFirst).toBe(forward().sameFirst);
		expect(backward().compared).toBe(forward().compared);
		expect(forward().sameFirst).toBeLessThanOrEqual(forward().compared);
		expectPoints(forward().gain);
	});
});

it("K31 gives in parts the same probes as one run over the same seeds", () => {
	const parts = lanePressureParts(7, 3);
	expect(parts.map(({ from, to }) => [from, to])).toEqual([
		[0, 3],
		[3, 6],
		[6, 7],
	]);
	expect(lanePressureOf(parts.flatMap(({ pairs }) => pairs()))).toEqual(
		lanePressureProbes(7),
	);
});

describe("skirmishingProbes (K33)", () => {
	const forward = () => skirmishingProbes(PAIRS, 40, 80);
	const backward = () => skirmishingProbes(PAIRS, 80, 40);

	it("finds no gain when both skirmishing values are equal", () => {
		expect(skirmishingProbes(PAIRS, 60, 60).gain).toBe(0);
	});

	it("measures the high value against the low one: swapping them flips the sign", () => {
		expect(backward().gain).toBeCloseTo(-forward().gain, 9);
		expectPoints(forward().gain);
	});

	// The gain is about 10 pp and a game has few ganks: 3 pairs may see none of
	// it, so 100 are played, in parts that a busy machine ends in time (#1927).
	describe("a jungler who skirmishes better", () => {
		const parts = skirmishingParts(100, 10, 0, 100);

		it.each(parts)("plays seeds $from to $to", ({ from, to, pairs }) => {
			expect(pairs()).toHaveLength(to - from);
		});

		it("wins more ganks", () => {
			const { gain } = skirmishingOf(parts.flatMap(({ pairs }) => pairs()));
			expect(gain).toBeGreaterThan(0);
		});
	});

	it("counts the small fights of both games, whatever the order of the values", () => {
		// Of every 100 groups of 3 pairs, some have no small fight (#1916), and one
		// of 40 groups of 10 neither (#1301).
		const { small } = skirmishingProbes(20, 40, 80);
		expect(skirmishingProbes(20, 80, 40).small).toBeCloseTo(small, 9);
		expect(small).toBeGreaterThan(0);
		expect(small).toBeLessThanOrEqual(100);
	});
});

describe("pressureSetups (K30)", () => {
	const game5 = { game: 5, decisive: true, stage: "playoffs" } as const;

	it("changes only the composure of team a's mid in the first setup", () => {
		const [low, base] = pressureSetups(0, 20, game5);
		const original = scenario(0, 0, "control");
		expect(base.match).toEqual(original.match);
		const changed = low.match.players.filter(
			(p, i) => JSON.stringify(p) !== JSON.stringify(base.match.players[i]),
		);
		expect(changed.map((p) => [p.id, p.attributes.composure])).toEqual([
			["a-mid", 20],
		]);
	});

	it("puts team a on blue on even seeds and on red on odd ones", () => {
		for (const seed of [0, 1, 2, 3]) {
			const [low, base] = pressureSetups(seed, 20, game5);
			const blue = seed % 2 === 0 ? "a" : "b";
			expect([low.blue.team, base.blue.team]).toEqual([blue, blue]);
			expect(low.red.team).not.toBe(blue);
		}
	});

	it("gives both teams the series so far: a lost the last game, b won it", () => {
		const [, early] = pressureSetups(0, 20, { ...game5, game: 1 });
		const [, late] = pressureSetups(0, 20, game5);
		// A decisive game 5 after a lost game 4 weighs on team a, not on b.
		expect(late.mental).not.toEqual(early.mental);
		const [lowLate] = pressureSetups(0, 20, game5);
		expect(lowLate.mental).not.toEqual(late.mental);
	});
});

describe("pressureProbes (K30)", () => {
	it("batches each report block from its own seed without filling gaps", () => {
		const sample = pressureSample(
			7,
			30,
			{ game: 5, decisive: true, stage: "final" },
			3,
			[0, 4000, 8000],
		);
		expect(sample.parts.map(({ from, to }) => [from, to])).toEqual([
			[0, 3],
			[3, 6],
			[6, 7],
			[4000, 4003],
			[4003, 4006],
			[4006, 4007],
			[8000, 8003],
			[8003, 8006],
			[8006, 8007],
		]);
	});
	const context = { game: 5, decisive: true, stage: "playoffs" } as const;

	it("measures nothing when the probed composure is the pool's 60", () => {
		expect(pressureProbes(PAIRS, 60, context)).toEqual({
			loss: 0,
			probed: 0,
			marginSquared: 0,
		});
	});

	// A mid at 0 moves the chance of each contest he plays by a few points, so
	// a paired game only changes where the roll falls in between: team a's
	// result or a rating of its five in about one pair in seven, the mid's own
	// in one in ten (200 pairs, #1475). A few pairs often see nothing; 25 leave
	// about 3 %. How much and which way the ratings move is K30's, over 2,400.
	it("sees the paired games change when the probed mid's composure drops", () => {
		const probe = pressureProbes(25, 0, context);
		expect(probe).not.toEqual({ loss: 0, probed: 0, marginSquared: 0 });
		expectPoints(probe.loss);
	});

	// K30 plays its pairs in parts, one test each, so no test plays them all.
	it("gives in parts the same probes as one run over the same seeds", () => {
		const sample = pressureSample(7, 0, context, 3);
		expect(sample.parts.map(({ from, to }) => [from, to])).toEqual([
			[0, 3],
			[3, 6],
			[6, 7],
		]);
		expect(sample.probes()).toEqual(pressureProbes(7, 0, context));
	});
});
