import { describe, expect, it } from "vitest";
import lcp from "../content/real/formats/lcp.json";
import lcs from "../content/real/formats/lcs.json";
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

describe("LCS Lock-In Swiss standings (#773)", () => {
	// Rules: https://lolesports.com/en-US/news/lcs-2026-updates. Three rounds,
	// so the record is wins-losses with 3 games each: 3-0 first, 0-3 last and
	// "among the 1-2 teams, the one with the best game record" takes seed 5.
	const lcsEntrants = lcs.stages[0]?.entrants as { teams: string[] };
	const lcsTeams = lcsEntrants.teams;
	const lcsRoster = lcsTeams.map((id, i) => ({
		id,
		competition: "LCS",
		region: "LCS",
		rank: i + 1,
	}));

	it("ranks 3-0, then 2-1, then the 1-2 teams by game record, then 0-3", () => {
		const built = buildStageGraph([{ ...lcs, slots: [] }], lcsRoster);
		if (!built.ok) throw new Error(JSON.stringify(built.error));
		const node = built.graph.nodes.get(
			stageKey({ competition: "LCS", stage: "lock-in-swiss" }),
		);
		if (!node) throw new Error("No Lock-In Swiss stage");
		const [a, b, c, d, e, f, g, h] = lcsTeams as [
			string,
			string,
			string,
			string,
			string,
			string,
			string,
			string,
		];
		const s = (x: string, y: string, winsX: number, winsY: number) =>
			({ a: x, b: y, winsA: winsX, winsB: winsY }) satisfies SeriesResult;
		// E, F and G finish 1-2 with game differences -3, 0 and -2.
		const results = [
			s(a, h, 2, 0),
			s(a, b, 2, 0),
			s(a, c, 2, 1),
			s(b, d, 2, 0),
			s(b, e, 2, 0),
			s(c, f, 2, 0),
			s(c, g, 2, 1),
			s(d, h, 2, 0),
			s(d, g, 2, 0),
			s(e, h, 2, 1),
			s(f, e, 2, 0),
			s(g, f, 2, 1),
		];
		const { rows } = computeStageStandings(node, new Map(), {
			teams: [h, g, f, e, d, c, b, a],
			results,
			cuts: [],
			rootSeed: 7,
			season: 2026,
		});
		const order = rows.map((row) => row.team);
		expect(order[0]).toBe(a);
		expect(new Set(order.slice(1, 4))).toEqual(new Set([b, c, d]));
		expect(order.slice(4, 7)).toEqual([f, g, e]);
		expect(order[7]).toBe(h);
	});
});
