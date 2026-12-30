import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import { buildStageGraph } from "../competition/stage-graph";
import { stageKey } from "../competition/stage-model";
import { loadRealContent } from "../content";
import { type BoardClubs, reviewAiBoards } from "./ai-boards";
import {
	type BoardSeason,
	type BoardStage,
	boardObjectives,
	pendingObjectives,
} from "./objectives";
import { TRUST_MAX } from "./sacking";

// #2236: the board waits only for what a club can still play. Two clubs of the
// LPL are out of its summer split once the spring one ends, so nothing can
// make up for what they missed until then.

const real = seasonBody("real", loadRealContent());
const { graph } = buildStageGraph(real.competitions, real.teams) as {
	graph: BoardSeason["graph"];
};
const clubs = real.teams
	.filter(({ competition }) => competition === "LPL")
	.sort((a, b) => a.rank - b.rank)
	.map(({ id }) => id);
const [out = "", through = ""] = [clubs[13], clubs[9]];

const { top, low } = { top: clubs.slice(0, 8), low: clubs.slice(8) };
const WINTER = {
	"split-1-high": clubs.slice(0, 6),
	"split-1-mid": clubs.slice(6, 10),
	"split-1-low": clubs.slice(10),
	"split-1-ladder-a": [clubs[4], clubs[7], clubs[8], clubs[11]],
	"split-1-ladder-b": [clubs[5], clubs[6], clubs[9], clubs[10]],
	"split-1-playoffs": top,
};
const SPRING = {
	"split-2-high": top,
	"split-2-low": low,
	"split-2-playin-1": [clubs[4], clubs[11]],
	"split-2-playin-2": [clubs[5], clubs[10]],
	"split-2-playin-3": [clubs[6], clubs[9]],
	"split-2-playin-4": [clubs[7], clubs[8]],
	"split-2-playoffs": top,
};

/** The season once these stages of the LPL ended as they say. */
const after = (order: Readonly<Record<string, readonly unknown[]>>) =>
	({
		...{ year: 2026, graph, formats: real.competitions },
		qualifications: new Map(),
		stages: new Map(
			Object.entries(order).map(([stage, teams]) => [
				stageKey({ competition: "LPL", stage }),
				{
					done: true,
					standings: { rows: teams.map((team, n) => ({ team, rank: n + 1 })) },
				} as unknown as BoardStage,
			]),
		),
	}) as BoardSeason;

const pendingOf = (season: BoardSeason, team: string) =>
	pendingObjectives(
		season,
		team,
		boardObjectives(real, team).objectives,
		[],
	).map(({ id }) => id);

describe("the objectives a club can still meet (#2236)", () => {
	it("are all of them until a split leaves it out of the next", () => {
		const every = ["LPL/winter", "LPL/spring", "LPL/summer"];
		expect(pendingOf(after({}), out)).toEqual(every);
		expect(pendingOf(after(WINTER), out)).toEqual(every);
	});

	it("leave out the split it has not reached, as soon as that is known", () => {
		const season = after({ ...WINTER, ...SPRING });
		expect(pendingOf(season, out)).not.toContain("LPL/summer");
		// A loser of the play-in plays the summer from its lower group.
		expect(pendingOf(season, through)).toContain("LPL/summer");
		expect(pendingOf(season, top[0] ?? "")).toContain("LPL/summer");
	});

	it("decide its manager with its last split, not in the next season", () => {
		const boards = (season: BoardSeason, last = new Map()) =>
			reviewAiBoards(
				season,
				{
					...{ team: "", sacked: null, sacking: true, finances: null },
					objectiveChanges: [],
					managers: [{ team: out, since: 2020 }],
				} as unknown as BoardClubs,
				last,
			);
		const winter = boards(after(WINTER));
		expect(winter.get(out)?.reason).toBeNull();
		expect(winter.get(out)?.trust).toBeGreaterThan(TRUST_MAX * 0.9);
		const spring = boards(after({ ...WINTER, ...SPRING }), winter);
		expect(spring.get(out)).toMatchObject({ trust: 0, reason: "grave" });
	});
});
