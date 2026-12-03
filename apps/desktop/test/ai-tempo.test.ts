import { describe, expect, test } from "vitest";
import {
	type AiTempoInput,
	aiTempo,
} from "../src/renderer/draft/broadcast/ai-tempo";
import { pacing } from "../src/renderer/draft/broadcast/pacing";

// Chances per 10,000: an obvious choice leaves its runner-up far behind; a
// close one has a runner-up nearly as likely.
const obvious = [
	{ champion: "b", chance: 300 },
	{ champion: "c", chance: 100 },
];
const close = [
	{ champion: "b", chance: 4_200 },
	{ champion: "c", chance: 600 },
];

const input = (change: Partial<AiTempoInput> = {}): AiTempoInput => ({
	decision: {
		game: 1,
		step: 6,
		team: "forge",
		champion: "a",
		alternatives: obvious,
	},
	personality: "balanced",
	pace: "realistic",
	reduced: false,
	turnMs: 30_000,
	...change,
});
const withAlternatives = (
	alternatives: AiTempoInput["decision"]["alternatives"],
	change: Partial<AiTempoInput["decision"]> = {},
) => ({
	decision: { ...input().decision, alternatives, ...change },
});

// Many decisions of a series, so the rules hold for every seed.
const steps = Array.from({ length: 20 }, (_, step) => step);
const games = [1, 2, 3, 4, 5];
const everyDecision = (change: Partial<AiTempoInput> = {}) =>
	games.flatMap((game) =>
		steps.map((step) => {
			const base = input(change);
			return { ...base, decision: { ...base.decision, game, step } };
		}),
	);

describe("realistic pace", () => {
	test("a close decision takes longer than an obvious one", () => {
		for (const decision of everyDecision()) {
			const quick = aiTempo(decision).lockMs;
			const slow = aiTempo({
				...decision,
				decision: { ...decision.decision, alternatives: close },
			}).lockMs;
			expect(slow).toBeGreaterThan(quick);
		}
	});

	test("the last picks take longer than the first bans", () => {
		const early = aiTempo(input(withAlternatives(obvious, { step: 0 })));
		const late = aiTempo(input(withAlternatives(obvious, { step: 19 })));
		expect(late.lockMs).toBeGreaterThan(early.lockMs);
	});

	test("waits between 1 and 6 s and never longer than the turn", () => {
		for (const alternatives of [obvious, close]) {
			for (const decision of everyDecision(withAlternatives(alternatives))) {
				const { lockMs } = aiTempo(decision);
				expect(lockMs).toBeGreaterThanOrEqual(1_000);
				expect(lockMs).toBeLessThanOrEqual(6_000);
			}
		}
		const short = aiTempo(input({ ...withAlternatives(close), turnMs: 2_000 }));
		expect(short.lockMs).toBeLessThanOrEqual(2_000);
	});

	test("the same decision always gives the same times and feint", () => {
		for (const decision of everyDecision(withAlternatives(close))) {
			expect(aiTempo(decision)).toEqual(aiTempo(structuredClone(decision)));
		}
	});

	test("feints only on close decisions, with another top option, then shows the choice", () => {
		const feints = everyDecision(withAlternatives(close))
			.map(aiTempo)
			.filter((tempo) => tempo.feints.length > 0);
		expect(feints.length).toBeGreaterThan(0);
		for (const tempo of feints) {
			expect(tempo.feints).toEqual(["b"]);
			expect(tempo.beats.map((beat) => beat.hover)).toEqual(["b", "a"]);
			const [first, second] = tempo.beats;
			expect(first?.atMs).toBeLessThan(second?.atMs ?? 0);
			expect(second?.atMs).toBeLessThan(tempo.lockMs);
		}
		for (const decision of everyDecision()) {
			expect(aiTempo(decision).feints).toEqual([]);
		}
	});

	test("on a very close decision it may change several times, by coach, and always ends on its choice", () => {
		const veryClose = [
			{ champion: "b", chance: 3_000 },
			{ champion: "c", chance: 2_500 },
			{ champion: "d", chance: 2_200 },
		];
		const most = (personality: AiTempoInput["personality"]) =>
			Math.max(
				...everyDecision({ ...withAlternatives(veryClose), personality }).map(
					(decision) => {
						const tempo = aiTempo(decision);
						const hovers = tempo.beats.map((beat) => beat.hover);
						expect(hovers.at(-1)).toBe("a");
						expect(hovers.slice(0, -1)).toEqual(tempo.feints);
						for (const [i, beat] of tempo.beats.entries()) {
							expect(beat.atMs).toBeLessThan(
								tempo.beats[i + 1]?.atMs ?? tempo.lockMs,
							);
							expect(beat.hover).not.toBe(tempo.beats[i + 1]?.hover);
						}
						return tempo.feints.length;
					},
				),
			);
		expect(most("meta")).toBe(1);
		expect(most("balanced")).toBe(2);
		expect(most("counterpick")).toBe(3);
	});

	test("without a feint it hovers its choice before locking it", () => {
		const tempo = aiTempo(input());
		expect(tempo.beats).toEqual([{ atMs: expect.any(Number), hover: "a" }]);
		expect(tempo.beats[0]?.atMs).toBeLessThan(tempo.lockMs);
	});

	test("an empty ban only waits", () => {
		const tempo = aiTempo(input(withAlternatives(close, { champion: null })));
		expect(tempo.beats).toEqual([]);
		expect(tempo.feints).toEqual([]);
	});

	test("a decisive coach is quicker and feints less than a mind-games one", () => {
		const decisive = everyDecision({
			...withAlternatives(close),
			personality: "meta",
		}).map(aiTempo);
		const tricky = everyDecision({
			...withAlternatives(close),
			personality: "counterpick",
		}).map(aiTempo);
		const total = (tempos: typeof decisive) =>
			tempos.reduce((sum, tempo) => sum + tempo.lockMs, 0);
		const feints = (tempos: typeof decisive) =>
			tempos.filter((tempo) => tempo.feints.length > 0).length;
		expect(total(decisive)).toBeLessThan(total(tricky));
		expect(feints(decisive)).toBeLessThan(feints(tricky));
	});
});

describe("never feints", () => {
	test("with reduced motion", () => {
		for (const decision of everyDecision({
			...withAlternatives(close),
			reduced: true,
		})) {
			expect(aiTempo(decision).feints).toEqual([]);
		}
	});

	test("at the fast pace, which keeps today's fixed pause and shows no hover", () => {
		for (const decision of everyDecision({
			...withAlternatives(close),
			pace: "fast",
		})) {
			expect(aiTempo(decision)).toEqual({
				beats: [],
				feints: [],
				lockMs: pacing.aiPauseMs,
			});
		}
	});
});
