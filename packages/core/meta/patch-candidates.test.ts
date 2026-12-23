import type { AiContent, Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { packagedDraftContent } from "../content";
import { patchCandidates } from "./patch-candidates";
import type { PatchStats } from "./patch-stats";
import { byRole, type MetaState, patchZero } from "./power";

// Plan 18, M5 and M6: who a patch can nerf, buff or adjust.

type Champion = AiContent["champions"][number];
const template = packagedDraftContent.champions[0] as Champion;
const champion = (id: string, ...roles: Role[]): Champion => ({
	...template,
	id,
	positions: roles.map((role) => ({ role, tier: "B" })),
});
const champions = [
	champion("a", "mid"),
	champion("b", "mid"),
	champion("c", "mid", "top"),
	champion("d", "mid", "top"),
];

/** 200 games where each champion has `[picks, wins, bans]` in mid. */
const stats = (
	mid: Record<string, readonly [number, number, number]>,
	games = 200,
): PatchStats => ({
	games,
	picks: byRole((role) =>
		role === "mid"
			? new Map(
					Object.entries(mid)
						.filter(([, [picks]]) => picks > 0)
						.map(([id, [picks, wins]]) => [id, { picks, wins }]),
				)
			: new Map(),
	),
	drafting: [],
	bans: new Map(Object.entries(mid).map(([id, [, , bans]]) => [id, bans])),
});
const find = (
	mid: Record<string, readonly [number, number, number]>,
	games?: number,
	meta: MetaState = patchZero(champions),
) => {
	const found = patchCandidates(meta, stats(mid, games), champions);
	const names = (rows: typeof found.dominant) =>
		rows.map(({ champion: id, role }) => `${id} ${role}`);
	return {
		dominant: names(found.dominant),
		forgotten: names(found.forgotten),
		others: names(found.others),
		rows: found,
	};
};
const even = [30, 15, 0] as const;

describe("the candidates of a patch", () => {
	it("nerfs who is in 40 % of the games, picked or banned", () => {
		const found = find({ a: [40, 20, 40], b: [40, 20, 39], c: even, d: even });
		expect(found.dominant).toEqual(["a mid"]);
		expect(found.others).toContain("b mid");
	});

	it("nerfs who wins too much, as far as its games tell", () => {
		const found = find({ a: [40, 26, 0], b: [40, 24, 0], c: even, d: even });
		expect(found.dominant).toEqual(["a mid"]);
		// Seven wins in seven games say nothing yet; eight do.
		expect(find({ a: [7, 7, 0], b: [40, 26, 0] }).dominant).toEqual(["b mid"]);
	});

	it("puts first who is further over the bar", () => {
		const { dominant } = find({
			a: [80, 40, 100],
			b: [50, 25, 50],
			c: even,
			d: even,
		}).rows;
		const [a = 0, b = 0] = dominant.map(({ excess }) => excess);
		expect(a).toBeGreaterThan(b);
		expect(b).toBeGreaterThan(0);
	});

	it("does not take a small sample for dominance (M5)", () => {
		const few = { a: [2, 2, 5], b: [4, 4, 4] } as const;
		expect(find(few, 10).dominant).toEqual(["b mid"]);
	});

	it("buffs who appears in under 1 % of all the games (M6)", () => {
		const found = find({ a: [1, 0, 0], b: [1, 1, 1], d: even });
		// `c` plays two roles and neither was seen.
		expect(found.forgotten).toEqual(["c top", "a mid", "c mid"]);
		expect(found.others).toEqual(["d top", "b mid", "d mid"]);
	});

	it("does not forget who is played in one region only", () => {
		// 20 % of one league of six is over 3 % of all the games.
		expect(find({ a: [7, 3, 0], b: even, c: even, d: even }).forgotten).toEqual(
			[],
		);
	});

	it("leaves alone who is always banned and never picked", () => {
		// It is not weak, so it gets no buff; without picks it gets no nerf.
		const found = find({ a: [0, 0, 150], b: even, c: even, d: even });
		for (const pool of [found.dominant, found.forgotten, found.others])
			expect(pool).not.toContain("a mid");
	});

	it("never buffs another role of who dominates one", () => {
		const found = find({ a: even, b: even, c: [90, 45, 20], d: even });
		expect(found.dominant).toEqual(["c mid"]);
		expect([...found.forgotten, ...found.others]).not.toContain("c top");
	});

	it("skips who has nobody to pass in its role", () => {
		const zero = patchZero(champions);
		const at = (id: string, power: number): MetaState => ({
			...zero,
			power: { ...zero.power, mid: new Map(zero.power.mid).set(id, power) },
		});
		const nerfed = { a: [90, 45, 20], b: even, d: even } as const;
		expect(find(nerfed).dominant).toEqual(["a mid"]);
		expect(find(nerfed, 200, at("a", 1)).dominant).toEqual([]);
		expect(find({ b: even }).forgotten).toContain("a mid");
		expect(find({ b: even }, 200, at("a", 9999)).forgotten).not.toContain(
			"a mid",
		);
	});

	it("only lets an adjustment go down with games in the role", () => {
		const { others } = find({ a: even, b: even, c: even, d: even }).rows;
		const directions = (id: string, role: Role) =>
			others.find((row) => row.champion === id && row.role === role)
				?.directions;
		expect(directions("c", "mid")).toEqual([1, -1]);
		expect(directions("c", "top")).toEqual([1]);
	});

	it("forgets nobody in a patch without games", () => {
		const found = find({}, 0);
		expect(found.dominant).toEqual([]);
		expect(found.forgotten).toEqual([]);
		expect(found.others).toHaveLength(6);
	});
});
