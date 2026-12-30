import * as fc from "fast-check";
import { expect, it } from "vitest";
import { indexContent } from "../content/content-index";
import { loadRealContent } from "../content/real";
import { DRAFT_ORDER } from "../draft-rules/order";
import { banScores } from "./components/ban";
import { pickScorer } from "./components/pick";
import type { AiContext } from "./context";
import { replyScorer } from "./reply-scorer";

// The AI keeps what recent decisions read (#584). Whatever was read before, a
// decision scores as it does on a copy of the content nobody has read yet.
const content = loadRealContent().draft;
const ids = content.champions.map((c) => c.id);
const teams = [...indexContent(content).rosters.keys()];
const id = fc.constantFrom(...ids);

const decision = fc
	.record({
		teams: fc.uniqueArray(fc.constantFrom(...teams), {
			minLength: 2,
			maxLength: 2,
		}),
		step: fc.integer({ min: 0, max: DRAFT_ORDER.length - 1 }),
		taken: fc.uniqueArray(id, { maxLength: 18 }),
		split: fc.integer({ min: 0, max: 10 }),
		fearless: fc.constantFrom("hard", "soft", "off" as const),
		game: fc.integer({ min: 1, max: 5 }),
		wins: fc.tuple(
			fc.integer({ min: 0, max: 2 }),
			fc.integer({ min: 0, max: 2 }),
		),
		knowsRivalPools: fc.boolean(),
		readsMastery: fc.boolean(),
	})
	.map(({ teams: [team, rival], step, taken, split, ...rest }): AiContext => {
		const picks = taken.slice(0, split);
		return {
			content,
			team: team as string,
			rival: rival as string,
			order: DRAFT_ORDER[step]?.order ?? "first",
			side: step % 2 === 0 ? "blue" : "red",
			step,
			picks: {
				[team as string]: picks.filter((_, i) => i % 2 === 0).slice(0, 4),
				[rival as string]: picks.filter((_, i) => i % 2 === 1).slice(0, 4),
			},
			bans: taken.slice(split),
			winsNeeded: 3,
			...rest,
		};
	});

const read = (ctx: AiContext) => {
	const pick = pickScorer(ctx);
	const ban = banScores(ctx);
	const taken = new Set([...Object.values(ctx.picks).flat(), ...ctx.bans]);
	const free = ids.filter((champion) => !taken.has(champion));
	return {
		picks: free.map((champion) => ({ ...pick(champion) })),
		bans: free.map((champion) => ban(champion)),
		reply: free[0] ? replyScorer(ctx, free)(free[0]) : undefined,
	};
};

/** A decision that differs from `ctx` in one input only. */
const variant = (ctx: AiContext) =>
	fc.oneof(
		fc.integer({ min: 1, max: 5 }).map((game) => ({ ...ctx, game })),
		fc
			.tuple(fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 2 }))
			.map((wins) => ({ ...ctx, wins })),
		fc
			.constantFrom("hard", "soft", "off" as const)
			.map((fearless) => ({ ...ctx, fearless })),
		fc
			.integer({ min: 0, max: DRAFT_ORDER.length - 1 })
			.map((step) => ({ ...ctx, step })),
		// A first-phase ban and a second-phase one.
		fc.constantFrom(2, 13).map((step) => ({ ...ctx, step })),
		fc.boolean().map((knowsRivalPools) => ({ ...ctx, knowsRivalPools })),
		fc.boolean().map((readsMastery) => ({ ...ctx, readsMastery })),
		fc
			.constantFrom("first", "last" as const)
			.map((order) => ({ ...ctx, order })),
		id.map((ban) => ({ ...ctx, bans: [...ctx.bans, ban] })),
		id.map((pick) => ({
			...ctx,
			picks: {
				...ctx.picks,
				[ctx.rival]: [...(ctx.picks[ctx.rival] ?? []), pick],
			},
		})),
		id.map((pick) => ({
			...ctx,
			picks: {
				...ctx.picks,
				[ctx.team]: [...(ctx.picks[ctx.team] ?? []), pick],
			},
		})),
		fc.constant({ ...ctx, team: ctx.rival, rival: ctx.team }),
	);

it("scores a decision as a cold read does, whatever was read before", async () => {
	await fc.assert(
		fc.property(
			decision.chain((ctx) =>
				fc
					.array(variant(ctx), { minLength: 1, maxLength: 4 })
					.map((v) => [ctx, ...v]),
			),
			(ctxs) => {
				for (const ctx of ctxs) {
					const cold = { ...ctx, content: { ...content } };
					expect(read(ctx)).toEqual(read(cold));
				}
			},
		),
		{ numRuns: 80 },
	);
}, 60_000);
