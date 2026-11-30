import { describe, expect, it } from "vitest";
import lcp from "../content/real/formats/lcp.json";
import { buildStageGraph, stageKey } from "../index";
import { computeStageStandings, type SeriesResult } from "./standings";

const roster = lcp.stages[0]?.entrants as { teams: string[] };
const teams = roster.teams.map((id, i) => ({
	id,
	competition: "LCP",
	region: "LCP",
	rank: i + 1,
}));

function lcpNodes() {
	// Without the international events, so the LCP builds on its own.
	const built = buildStageGraph([{ ...lcp, slots: [] }], teams);
	if (!built.ok) throw new Error(JSON.stringify(built.error));
	return built.graph.nodes;
}

describe("LCP Swiss standings (#734)", () => {
	it("ranks a 3-1 team above a 3-2 team with a better game difference", () => {
		const node = lcpNodes().get(
			stageKey({ competition: "LCP", stage: "split-3-swiss" }),
		);
		if (!node) throw new Error("No LCP Swiss stage");
		const [a, b, ...rest] = roster.teams as [string, string, ...string[]];
		const won = (x: string, y: string, winsX: number, winsY: number) =>
			({ a: x, b: y, winsA: winsX, winsB: winsY }) satisfies SeriesResult;
		// A goes 3-1 with games 7-5; B goes 3-2 with games 9-6.
		const results = [
			won(a, rest[0] ?? "", 2, 1),
			won(a, rest[1] ?? "", 2, 1),
			won(a, rest[2] ?? "", 0, 2),
			won(a, rest[3] ?? "", 3, 1),
			won(b, rest[4] ?? "", 2, 0),
			won(b, rest[5] ?? "", 2, 0),
			won(b, rest[0] ?? "", 1, 2),
			won(b, rest[1] ?? "", 1, 2),
			won(b, rest[2] ?? "", 3, 2),
		];
		const { rows } = computeStageStandings(node, new Map(), {
			teams: [b, a, ...rest],
			results,
			cuts: [],
			rootSeed: 7,
			season: 2026,
		});
		expect(rows.slice(0, 2).map((row) => row.team)).toEqual([a, b]);
	});

	it("keeps the competition criteria in every other LCP stage", () => {
		const others = [...lcpNodes().values()].filter(
			(node) => node.ref.stage !== "split-3-swiss",
		);
		expect(others).toHaveLength(lcp.stages.length - 1);
		for (const node of others) expect(node.tiebreak).toEqual(lcp.tiebreak);
		expect(lcp.tiebreak).not.toContain("seriesLosses");
	});
});
