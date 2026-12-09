import type { AiSettings, SideChoice } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { choose } from "./choose";
import { planFit, planOf, sidePlan } from "./components/map-side";
import { pickComponents } from "./components/pick";
import type { AiContext } from "./context";
import { points, scenario } from "./fixtures/scenario";
import { PROFILES } from "./profiles";
import { decideSide } from "./side-choice";

const SEEDS = 200;

/** What the AI picks over `SEEDS` seeds on the same board. */
function picks(ctx: AiContext): string[] {
	const score = pickComponents(ctx);
	const candidates = ctx.content.champions.map((c) => ({
		champion: c.id,
		components: score(c.id),
	}));
	return Array.from({ length: SEEDS }, (_, seed) => {
		const rng = createRng(deriveSeed(seed, SCOPES.ai, 1, ctx.step));
		return choose(rng, candidates, PROFILES.balanced, "normal").champion;
	});
}

const fitting = (ctx: AiContext, plan: "dragon" | "baron") => (id: string) => {
	const champion = ctx.content.champions.find((c) => c.id === id);
	return champion ? planFit(champion, plan) > 0 : false;
};

describe("the map side's objective plan (issue #364)", () => {
	it("follows the pits #363 favours: blue the grubs and herald, red the dragons", () => {
		expect(sidePlan("blue")).toBe("baron");
		expect(sidePlan("red")).toBe("dragon");
	});

	it("a coach's objective priority is the team's plan; without one, its personality's", () => {
		expect(planOf("balanced", "dragon")).toBe("dragon");
		expect(planOf("early", "balanced")).toBe("dragon");
		expect(planOf("scaling", undefined)).toBe("baron");
		expect(planOf("side-lane", "balanced")).toBe("baron");
		expect(planOf("balanced", "balanced")).toBeUndefined();
	});

	it("fits the dragon plan with early power and engage, the baron plan with mid power, poke and splitpush", () => {
		const champion: Parameters<typeof planFit>[0] = {
			power: "early",
			archetypes: ["engage", "dive"],
		};
		expect(planFit(champion, "dragon")).toBeGreaterThan(0);
		expect(planFit(champion, "baron")).toBe(0);
		expect(
			planFit({ power: "mid", archetypes: ["poke", "splitpush"] }, "baron"),
		).toBeGreaterThan(planFit({ power: "mid", archetypes: [] }, "baron"));
	});
});

describe("the AI drafts for its map side (issue #364)", () => {
	it("on the red side it picks champions of the dragon plan more often than on blue", () => {
		const red = scenario({ side: "red" });
		const blue = scenario({ side: "blue" });
		const dragon = fitting(red, "dragon");
		expect(picks(red).filter(dragon).length).toBeGreaterThan(
			picks(blue).filter(dragon).length,
		);
	});

	it("on the blue side it picks champions of the baron plan more often than on red", () => {
		const red = scenario({ side: "red" });
		const blue = scenario({ side: "blue" });
		const baron = fitting(blue, "baron");
		expect(picks(blue).filter(baron).length).toBeGreaterThan(
			picks(red).filter(baron).length,
		);
	});

	it("explains it with its own component, and drops it when its own plan is the other one", () => {
		const ctx = scenario({ side: "red" });
		const id = ctx.content.champions.find((c) => planFit(c, "dragon") > 0)
			?.id as string;
		expect(points(pickComponents(ctx)(id), "sideObjectives")).toBeGreaterThan(
			0,
		);
		const own = scenario({ side: "red", plan: "baron" });
		expect(points(pickComponents(own)(id), "sideObjectives")).toBe(0);
	});
});

const SIDES: SideChoice[] = ["blue", "red"];

/** How often each choice wins over 200 seeds. */
const tally = (
	settings: AiSettings,
	plan: "dragon" | "baron" | undefined,
	options: readonly SideChoice[] = SIDES,
) => {
	const counts: Partial<Record<SideChoice, number>> = {};
	for (let seed = 0; seed < 200; seed++) {
		const rng = createRng(deriveSeed(seed, SCOPES.side, 1, 0));
		const { choice } = decideSide(rng, options, settings, plan);
		counts[choice] = (counts[choice] ?? 0) + 1;
	}
	return counts;
};

describe("the AI's side choice weighs its objective plan (issue #364)", () => {
	const hard = (personality: AiSettings["personality"]): AiSettings => ({
		personality,
		difficulty: "hard",
	});

	it("an early coach, whose plan is the dragons, takes the red side", () => {
		const counts = tally(hard("early"), planOf("early", "balanced"));
		expect(counts.red ?? 0).toBeGreaterThan(counts.blue ?? 0);
	});

	it("a scaling coach, whose plan is the herald and the baron, takes the blue side", () => {
		const counts = tally(hard("scaling"), planOf("scaling", "balanced"));
		expect(counts.blue ?? 0).toBeGreaterThan(counts.red ?? 0);
	});

	it("a coach without a plan keeps the blue side's general edge", () => {
		const counts = tally(hard("balanced"), undefined);
		expect(counts.blue ?? 0).toBeGreaterThan(counts.red ?? 0);
	});

	it("explains the side its plan wants with the plan's component", () => {
		const rng = createRng(deriveSeed(1, SCOPES.side, 1, 0));
		const decision = decideSide(rng, SIDES, hard("early"), "dragon");
		expect(decision.choice).toBe("red");
		expect(points([...decision.components], "sideObjectives")).toBeGreaterThan(
			0,
		);
	});
});
