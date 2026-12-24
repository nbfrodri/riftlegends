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
	const SEEDS = Array.from({ length: 300 }, (_, seed) => seed);
	const walksIn = (difficulty: Difficulty) =>
		SEEDS.filter(
			(seed) => decide([GUARD, PLAIN], difficulty, seed).champion === GUARD.id,
		).length;

	it("walks into it less often the better the coach is", () => {
		const [easy, normal, hard] = (["easy", "normal", "hard"] as const).map(
			walksIn,
		) as [number, number, number];
		// Two equal options for a coach who does not read crossings.
		expect(easy).toBeGreaterThan(120);
		expect(easy).toBeLessThan(180);
		expect(normal).toBeLessThan(easy / 2 + 15);
		expect(hard).toBeLessThan(normal / 2);
	});

	it("explains it among the reasons, which add up to the total", () => {
		const seed = SEEDS.find(
			(s) => decide([GUARD, PLAIN], "normal", s).champion === GUARD.id,
		) as number;
		const { components, total } = decide([GUARD, PLAIN], "normal", seed);
		expect(components.find((c) => c.key === "crossing")?.points).toBeLessThan(
			0,
		);
		expect(components.reduce((sum, c) => sum + c.points, 0)).toBe(total);
	});

	it("does not explain what an easy coach does not read", () => {
		for (const seed of SEEDS.slice(0, 20)) {
			const { components } = decide([GUARD, PLAIN], "easy", seed);
			expect(components.map((c) => c.key)).not.toContain("crossing");
		}
	});
});

describe("C9: only the 12 best options read the crossing", () => {
	/** Closes an engage team: it beats poke and is worth 4.5 points. */
	const answer = (id: string): Shape => support(id, ["wombo", "aoe"]);
	const others = Array.from({ length: 12 }, (_, i) =>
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
		// All tie before the crossing, so the last by id is the thirteenth.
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
