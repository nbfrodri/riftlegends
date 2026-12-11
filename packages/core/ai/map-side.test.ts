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

/** How well the picks fit `plan`, summed over the seeds. */
const fitOf = (ctx: AiContext, plan: "dragon" | "baron") =>
	picks(ctx).reduce((sum, id) => {
		const champion = ctx.content.champions.find((c) => c.id === id);
		return sum + (champion ? planFit(champion, plan) : 0);
	}, 0);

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
	// The second pick phase, before either team has shown a champion.
	const red = scenario({ side: "red", step: 17 });
	const blue = scenario({ side: "blue", step: 17 });

	it("on the red side its picks fit the dragon plan better than on blue", () => {
		expect(fitOf(red, "dragon")).toBeGreaterThan(fitOf(blue, "dragon"));
	});

	it("on the blue side its picks fit the baron plan better than on red", () => {
		expect(fitOf(blue, "baron")).toBeGreaterThan(fitOf(red, "baron"));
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

	it("the baron plan takes the blue side more often than no plan", () => {
		const blue = (plan: "baron" | undefined) =>
			tally(hard("scaling"), plan).blue ?? 0;
		expect(blue("baron")).toBeGreaterThan(blue(undefined));
	});

	it("a coach without a plan keeps the blue side's general edge", () => {
		const counts = tally(hard("balanced"), undefined);
		expect(counts.blue ?? 0).toBeGreaterThan(counts.red ?? 0);
	});

	it("explains the side its plan wants with the plan's component", () => {
		const rng = createRng(deriveSeed(1, SCOPES.side, 1, 0));
		const decision = decideSide(rng, SIDES, hard("early"), "dragon");
		expect(decision.choice).toBe("red");
		expect(points([...decision.components], "planSide")).toBeGreaterThan(0);
	});
});
