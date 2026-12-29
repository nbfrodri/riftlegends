import { expect, it } from "vitest";
import { indexContent } from "../content/content-index";
import { pickScorer, pickTotal, scorePick } from "./components/pick";
import type { AiContext } from "./context";
import { fixedParts } from "./fixed-parts";
import { points, scenario } from "./fixtures/scenario";
import { replyScorer } from "./reply-scorer";

// The shared search must name the champion that scoring every free champion
// one by one would, ties included (#584).

const bruteForce = (base: AiContext, open: readonly string[], last: string) => {
	const ctx: AiContext = {
		...base,
		picks: {
			...base.picks,
			[base.rival]: [...(base.picks[base.rival] ?? []), last],
		},
	};
	const score = pickScorer(ctx);
	let best: string | undefined;
	let bestTotal = Number.MIN_SAFE_INTEGER;
	for (const id of open) {
		if (id === last) continue;
		const total = pickTotal(score, id);
		if (
			total > bestTotal ||
			(total === bestTotal && (best === undefined || id < best))
		) {
			best = id;
			bestTotal = total;
		}
	}
	return best;
};

it.each([
	{ step: 6, order: "first", picks: { forge: ["reedclaw"], shoal: [] } },
	{
		step: 7,
		order: "last",
		picks: { forge: ["reedclaw", "glasswake"], shoal: ["waxblade"] },
	},
	{
		step: 11,
		order: "last",
		picks: { forge: ["reedclaw"], shoal: ["silkflare", "mosshelm"] },
	},
	{
		step: 19,
		order: "last",
		picks: {
			forge: ["glasswake", "reedclaw", "cragbell"],
			shoal: ["waxblade", "mosshelm"],
		},
	},
	// The replying team's pick-order plan (#364): secure, keep and counter.
	{
		step: 9,
		order: "last",
		picks: { forge: ["reedclaw"], shoal: ["cragbell"] },
	},
	{
		step: 16,
		order: "first",
		picks: {
			forge: ["saltspire", "coalstride"],
			shoal: ["duskroot", "copperfin", "bronzehook"],
		},
	},
	{
		step: 11,
		order: "first",
		picks: { forge: ["waxblade"], shoal: ["reedclaw", "copperfin"] },
	},
	{
		step: 19,
		order: "first",
		picks: {
			forge: ["waxblade", "mosshelm", "coalstride", "suncord"],
			shoal: ["glasswake", "reedclaw", "cragbell", "copperfin"],
		},
	},
	// The replying team's map-side plan (#364): its side's, or its own.
	{
		step: 9,
		order: "first",
		picks: { forge: ["reedclaw"], shoal: ["cragbell"] },
		side: "red",
	},
	{
		step: 16,
		order: "last",
		picks: {
			forge: ["saltspire", "coalstride"],
			shoal: ["duskroot", "copperfin", "bronzehook"],
		},
		side: "blue",
		plan: "dragon",
	},
] as const)(
	"replies like the one by one scoring at step $step",
	({ step, order, picks, ...plan }) => {
		const ctx = scenario({ step, order, picks });
		const { champions } = indexContent(ctx.content);
		const taken = new Set([...Object.values(picks).flat()]);
		const open = [...champions.keys()].filter((id) => !taken.has(id));
		const base: AiContext = {
			...ctx,
			team: ctx.rival,
			rival: ctx.team,
			order: order === "first" ? "last" : "first",
			wins: [ctx.wins[1], ctx.wins[0]],
			...plan,
		};
		const best = replyScorer(base, open);
		for (const last of open.slice(0, 40))
			expect(best(last), last).toBe(bruteForce(base, open, last));
	},
);

// The search stops at the first bound below the best total, so a bound under
// the total of its champion could lose the winner.
it.each([
	{ step: 6, order: "first", picks: { shoal: ["waxblade"] } },
	{ step: 9, order: "first", picks: { forge: ["reedclaw"] } },
	{ step: 11, order: "last", picks: { shoal: ["silkflare", "mosshelm"] } },
	{
		step: 19,
		order: "last",
		picks: { forge: ["glasswake"], shoal: ["waxblade", "mosshelm"] },
	},
] as const)("no champion scores above its bound at step $step", (turn) => {
	const ctx = scenario(turn);
	const parts = fixedParts(ctx);
	const score = pickScorer(ctx);
	for (const { id } of ctx.content.champions)
		expect(pickTotal(score, id)).toBeLessThanOrEqual(parts(id).bound);
});

it("a champion with several lanes open never scores more flex than its bound", () => {
	const ctx = scenario({ step: 6 });
	const parts = fixedParts(ctx);
	const flex = ctx.content.champions.map(({ id }) => ({
		scored: points(scorePick(ctx, id), "flex"),
		bound: parts(id).flexBound,
	}));
	expect(flex.some(({ scored }) => scored > 0)).toBe(true);
	for (const { scored, bound } of flex)
		expect(scored).toBeLessThanOrEqual(bound);
});
