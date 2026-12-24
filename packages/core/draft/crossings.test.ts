import type { AiContent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Difficulty } from "../ai/choose";
import { type Shape, shapedContent } from "../ai/fixtures/crossings";
import { fictionalMatchContent } from "../match/fixtures/content";
import { aiTurn } from "./ai-turn";
import { newGame } from "./game";
import { initialSeries, type SeriesState } from "./series";

// Forge has a tank and a carry, Shoal a full poke team, and only a support is
// left to pick or, in the bans, to deny.
const TAKEN: Shape[] = [
	{ id: "tank", role: "top", archetypes: ["tank"] },
	{ id: "carry", role: "bot", archetypes: ["carry"] },
	{ id: "poke-mid", role: "mid", archetypes: ["poke"], kit: ["siege"] },
	{ id: "poke-bot", role: "bot", archetypes: ["poke", "carry"] },
	{ id: "poke-top", role: "top", archetypes: ["poke"] },
];
const support = (id: string, kit: Shape["kit"] = []): Shape => ({
	id,
	role: "support",
	archetypes: ["utility"],
	kit,
});
/** Same worth for the AI but one: `a-guard` closes a line-up poke beats. */
const GUARD = support("a-guard", ["disengage"]);
const PLAIN = support("b-plain");
const LAST_OF_FIRST_PICKS = 11;

function decide(
	free: readonly Shape[],
	difficulty: Difficulty,
	seed: number,
	content: AiContent = shapedContent([...TAKEN, ...free]),
) {
	const state: SeriesState = {
		...initialSeries,
		config: {
			teams: ["forge", "shoal"],
			format: "bo1",
			fearless: "hard",
			timer: false,
			pool: content.champions.map((c) => c.id),
			seed,
			ai: [{ personality: "balanced", difficulty }, null],
		},
		phase: "draft",
		game: 1,
		content,
		match: fictionalMatchContent,
		draft: {
			...newGame("shoal", "forge"),
			step: LAST_OF_FIRST_PICKS,
			picks: {
				blue: ["poke-mid", "poke-bot", "poke-top"],
				red: ["tank", "carry"],
			},
		},
	};
	const result = aiTurn(state, {});
	if (!result.ok) throw new Error(result.error.code);
	const [decided] = result.facts;
	return decided as unknown as {
		champion: string;
		total: number;
		components: { key: string; points: number }[];
		alternatives: { champion: string }[];
	};
}

describe("C9: the draft AI avoids a bad crossing by difficulty", () => {
	const SEEDS = Array.from({ length: 2000 }, (_, seed) => seed);
	// Built once: it costs more than the decision itself.
	const free = [GUARD, PLAIN];
	const content = shapedContent([...TAKEN, ...free]);
	const choice = (difficulty: Difficulty, seed: number) =>
		decide(free, difficulty, seed, content);
	const walksIn = (difficulty: Difficulty) =>
		SEEDS.map((seed) => choice(difficulty, seed).champion === GUARD.id);

	it("walks into it less often the better the coach is", () => {
		const [easy, normal, hard] = [
			walksIn("easy"),
			walksIn("normal"),
			walksIn("hard"),
		];
		// The same seeds for both coaches, so only the ones where they part count.
		// If reading made no difference, each of those would fall either way like
		// a coin: their difference has a standard error of the root of how many
		// they are. The gap must pass two, squared to stay in integers.
		const gap = (worse: readonly boolean[], better: readonly boolean[]) => {
			const only = (a: readonly boolean[], b: readonly boolean[]) =>
				a.filter((walked, i) => walked && !b[i]).length;
			const avoided = only(worse, better);
			const fallen = only(better, worse);
			const difference = avoided - fallen;
			return { difference, noise: 4 * (avoided + fallen) };
		};
		for (const [worse, better] of [
			[easy, normal],
			[normal, hard],
		] as const) {
			const { difference, noise } = gap(worse, better);
			expect(difference).toBeGreaterThan(0);
			expect(difference * difference).toBeGreaterThan(noise);
		}
	});

	it("explains it among the reasons, which add up to the total", () => {
		const seed = SEEDS.find(
			(s) => choice("normal", s).champion === GUARD.id,
		) as number;
		const { components, total } = choice("normal", seed);
		expect(components.find((c) => c.key === "crossing")?.points).toBeLessThan(
			0,
		);
		expect(components.reduce((sum, c) => sum + c.points, 0)).toBe(total);
	});

	it("does not explain what an easy coach does not read", () => {
		for (const seed of SEEDS.slice(0, 20)) {
			const { components } = choice("easy", seed);
			expect(components.map((c) => c.key)).not.toContain("crossing");
		}
	});
});

describe("C9: only the options the coach chooses among read the crossing", () => {
	/** Closes an engage team: it beats poke and is worth 4.5 points. */
	const answer = (id: string): Shape => support(id, ["wombo", "aoe"]);
	const others = Array.from({ length: 7 }, (_, i) =>
		support(`option-${String(i).padStart(2, "0")}`),
	);
	const engage: Shape[] = [
		{ id: "tank", role: "top", archetypes: ["tank", "engage"] },
		{ id: "carry", role: "bot", archetypes: ["carry"], kit: ["aoe"] },
	];
	const contentWith = (free: readonly Shape[]) =>
		shapedContent([...engage, ...TAKEN.slice(2), ...free]);
	const seen = (free: readonly Shape[], content = contentWith(free)) => {
		const { champion, alternatives } = decide(free, "hard", 5, content);
		return [champion, ...alternatives.map((a) => a.champion)];
	};

	it("puts the answer first when it is one of them", () => {
		expect(seen([answer("option-05-answer"), ...others])[0]).toBe(
			"option-05-answer",
		);
	});

	it("leaves out the option after them, however good its crossing is", () => {
		// All tie before the crossing, and the coach reaches the seventh: the last
		// by id is the eighth.
		expect(seen([...others, answer("option-99")])).not.toContain("option-99");
	});

	it("breaks the ties by id, whatever the order of the content", () => {
		const free = [...others, answer("option-99"), answer("option-05-answer")];
		const content = contentWith(free);
		const reversed = {
			...content,
			champions: [...content.champions].reverse(),
		};
		expect(decide(free, "hard", 5, reversed)).toEqual(
			decide(free, "hard", 5, content),
		);
	});
});
