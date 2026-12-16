import { validateFormat } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { buildStageGraph, resolveStage, stageKey } from "../index";
import { buildDoubleElim, buildSingleElim } from "./bracket";
import { resolveBracket } from "./bracket-state";
import { bracketOrder, drawnPlaceKey } from "./qualification";
import { computeStandings, type SeriesResult } from "./standings";
import { pairSwissRound } from "./swiss";

const files = import.meta.glob("../content/real/formats/*.json", {
	eager: true,
	import: "default",
});
const leagues = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];
const teams = leagues.flatMap((competition) =>
	Array.from({ length: 4 }, (_, i) => ({
		id: `${competition}-${i + 1}`,
		competition,
		region: competition,
		rank: i + 1,
	})),
);

function replayBracket(
	bracket: ReturnType<typeof buildDoubleElim>,
	ids: string[],
) {
	const results: Record<string, string> = {};
	for (const match of bracket.matches) {
		const ready = resolveBracket(bracket, ids, results).matches.find(
			(m) => m.id === match.id,
		);
		if (ready?.status === "ready" && ready.teamA !== null)
			results[match.id] = ready.teamA;
	}
	return resolveBracket(bracket, ids, results);
}

type Outcome =
	Parameters<typeof resolveStage>[2] extends ReadonlyMap<string, infer V>
		? V
		: never;

function seasonFor(id: string, counts: readonly number[]) {
	const parsed = validateFormat(files[`../content/real/formats/${id}.json`]);
	expect(parsed).toMatchObject({ ok: true });
	if (!parsed.ok) throw new Error("Invalid international format");
	const event = parsed.competition;
	const domestic = leagues.map((league, i) => ({
		id: league,
		kind: "league",
		verified: false,
		tiebreak: [],
		stages: [
			{
				id: "split",
				entrants: {
					kind: "fixed",
					teams: teams.filter((t) => t.competition === league).map((t) => t.id),
				},
				window: { startWeek: 0, weeks: 1, matchDays: 2 },
				play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 3 },
			},
		],
		slots: [
			{
				to: id,
				rule: "standing",
				stage: "split",
				count: counts[i],
				cascade: "next",
			},
		],
	}));
	const built = buildStageGraph([...domestic, event], teams);
	expect(built).toMatchObject({ ok: true });
	if (!built.ok) throw new Error("Invalid season graph");
	const outcomes = new Map<string, Outcome>();
	for (const league of leagues) {
		outcomes.set(stageKey({ competition: league, stage: "split" }), {
			standings: {
				pending: [],
				rows: teams
					.filter((t) => t.competition === league)
					.map((t) => ({
						team: t.id,
						rank: t.rank,
						seriesWins: 0,
						seriesLosses: 0,
						gameWins: 0,
						gameLosses: 0,
						explanation: { criterion: "none", tied: [], values: {} },
					})),
			},
		});
	}
	const resolve = (stage: string, seed = 2026) =>
		resolveStage(built.graph, { competition: id, stage }, outcomes, seed, 2026);
	return { event, outcomes, resolve };
}

describe("chained 2026 international formats", () => {
	it.each([
		["first-stand", [2, 2, 1, 1, 1, 1], []],
		["msi", [2, 2, 2, 2, 2, 1], [["LCK-2", "LCS-2", "LEC-2", "LCP-2"]]],
		["worlds", [4, 4, 3, 3, 3, 2], [["LCS-3", "LEC-3", "CBLOL-2", "LCP-3"]]],
	] as const)(
		"%s validates and uses earlier results for its next stage",
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		(id, counts, participants) => {
			const { event, outcomes, resolve } = seasonFor(id, counts);
			const initial = id === "first-stand" ? ["groupA", "groupB"] : ["playin"];
			const next =
				id === "first-stand" ? "knockout" : id === "msi" ? "bracket" : "swiss";
			const openingTeams = new Set<string>();
			expect(resolve(next)).toMatchObject({ status: "pending" });
			for (const [index, stage] of initial.entries()) {
				const ready = resolve(stage);
				expect(ready.status).toBe("ready");
				const play = event.stages.find((s) => s.id === stage)?.play;
				if (ready.status !== "ready" || play?.type !== "doubleElim")
					throw new Error("Missing opening bracket");
				const entrants = ready.entrants.map((e) => e.team);
				if (id === "first-stand") expect(entrants).toHaveLength(4);
				else
					expect([...entrants].sort()).toEqual(
						[...(participants[index] ?? [])].sort(),
					);
				for (const team of entrants) {
					expect(openingTeams.has(team)).toBe(false);
					openingTeams.add(team);
				}
				const bracket = replayBracket(buildDoubleElim(play), entrants);
				if (id === "first-stand") {
					expect(bracket.matches.map((m) => m.id)).toEqual([
						"U1-1",
						"U1-2",
						"U2-1",
						"L1-1",
						"L2-1",
					]);
					expect(bracket.champion).toBe(
						bracket.matches.find((m) => m.id === "U2-1")?.winner,
					);
				}
				outcomes.set(stageKey({ competition: id, stage }), { bracket });
			}
			const ready = resolve(next);
			expect(ready.status).toBe("ready");
			if (ready.status !== "ready") throw new Error("Next stage still pending");
			expect(new Set(ready.entrants.map((e) => e.team)).size).toBe(
				ready.entrants.length,
			);
			expect(
				ready.entrants.filter((e) => e.source.kind === "bracket"),
			).toHaveLength(id === "first-stand" ? 4 : 1);
			if (id === "worlds") {
				expect(
					[1, 2, 3, 4].map(
						(pot) => ready.entrants.filter((e) => e.pot === pot).length,
					),
				).toEqual([4, 4, 4, 4]);
				const swiss = event.stages.find((s) => s.play.type === "swiss")?.play;
				if (swiss?.type !== "swiss") throw new Error("Missing Swiss");
				const round = pairSwissRound(
					ready.entrants.map(({ team, region, league }) => ({
						id: team,
						region,
						league,
					})),
					[],
					swiss,
					33,
					{ competition: 6, season: 2026, stage: 1 },
				);
				expect(round?.relaxed).toEqual([]);
				expect(round?.pairings).toHaveLength(8);
				expect(resolve("knockout")).toMatchObject({ status: "pending" });
			}
		},
	);
});

describe("#1299: places in a drawn bracket", () => {
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const drawn = (id: "msi" | "worlds", seed: number) => {
		const counts = id === "msi" ? [2, 2, 2, 2, 2, 1] : [4, 4, 3, 3, 3, 2];
		const { event, outcomes, resolve } = seasonFor(id, counts);
		const stage = id === "msi" ? "bracket" : "knockout";
		if (id === "msi") {
			const playin = resolve("playin", seed);
			const play = event.stages.find((s) => s.id === "playin")?.play;
			if (playin.status !== "ready" || play?.type !== "doubleElim")
				throw new Error("Missing play-in");
			const ids = playin.entrants.map((e) => e.team);
			outcomes.set(stageKey({ competition: id, stage: "playin" }), {
				bracket: replayBracket(buildDoubleElim(play), ids),
			});
		} else {
			// The knockout takes the top 8 of the Swiss, which only needs its table.
			outcomes.set(stageKey({ competition: id, stage: "swiss" }), {
				standings: {
					pending: [],
					rows: teams.slice(0, 16).map((t, i) => ({
						team: t.id,
						rank: i + 1,
						seriesWins: 0,
						seriesLosses: 0,
						gameWins: 0,
						gameLosses: 0,
						explanation: { criterion: "none", tied: [], values: {} },
					})),
				},
			});
		}
		const ready = resolve(stage, seed);
		const play = event.stages.find((s) => s.id === stage)?.play;
		if (ready.status !== "ready" || !ready.draw || !play) {
			throw new Error("Missing drawn bracket");
		}
		const bracket =
			play.type === "doubleElim"
				? buildDoubleElim(play)
				: play.type === "singleElim"
					? buildSingleElim(play)
					: undefined;
		if (!bracket) throw new Error("Not a bracket");
		return { ready, draw: ready.draw, bracket };
	};

	it.each(["msi", "worlds"] as const)(
		"%s: ties within a round go by pot, then league standing, then bracket seed",
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		(id) => {
			let differs = false;
			for (let seed = 0; seed < 12; seed++) {
				const { ready, draw, bracket } = drawn(id, seed);
				const ids = ready.entrants.map((e) => e.team);
				const tier = new Map(draw.tiers.map((t) => [t.team, t.tier]));
				const standing = new Map(
					ready.entrants.map((e) => [
						e.team,
						e.source.kind === "qualified"
							? e.source.place
							: e.source.kind === "standing"
								? e.source.rank
								: Number.MAX_SAFE_INTEGER,
					]),
				);
				// Each series goes to one side or the other, so upsets reach every round.
				let flip = seed;
				const results: Record<string, string> = {};
				for (;;) {
					const state = resolveBracket(bracket, ids, results);
					const next = state.matches.find((m) => m.status === "ready");
					if (!next) break;
					flip += 1;
					results[next.id] = (flip % 3 ? next.teamA : next.teamB) as string;
				}
				const state = resolveBracket(bracket, ids, results);
				const order =
					bracketOrder(state, drawnPlaceKey(draw.tiers, ready.entrants)) ?? [];
				const out = new Map<string, string>();
				for (const m of state.matches)
					if (m.loser !== null) out.set(m.loser, `${m.side}:${m.round}`);
				const key = (team: string) => [
					tier.get(team) as number,
					standing.get(team) as number,
					ids.indexOf(team),
				];
				for (const [i, a] of order.entries())
					for (const b of order.slice(i + 1)) {
						if (i < 2 || out.get(a) !== out.get(b)) continue;
						const [ka, kb] = [key(a), key(b)];
						const first = ka.findIndex((v, k) => v !== kb[k]);
						expect(ka[first] as number).toBeLessThan(kb[first] as number);
						if (ids.indexOf(a) > ids.indexOf(b)) differs = true;
					}
			}
			// In the Worlds knockout a worse pot can hold a better seed.
			expect(differs).toBe(id === "worlds");
		},
	);
});

describe("First Stand groups (plan 12 §6, SO17)", () => {
	const POTS = [
		["LPL-1", "LCK-1"],
		["LEC-1", "LCS-1"],
		["LCP-1", "CBLOL-1"],
		["LCK-2", "LPL-2"],
	];
	const groups = (seed: number) => {
		const { resolve } = seasonFor("first-stand", [2, 2, 1, 1, 1, 1]);
		return ["groupA", "groupB"].map((stage) => {
			const ready = resolve(stage, seed);
			if (ready.status !== "ready") throw new Error("Group not ready");
			return ready.entrants.map((e) => e.team);
		});
	};

	it("is the same draw for the same seed and can change with another", () => {
		expect(groups(7)).toEqual(groups(7));
		const seen = new Set(
			Array.from({ length: 12 }, (_, seed) => JSON.stringify(groups(seed))),
		);
		expect(seen.size).toBeGreaterThan(1);
	});

	it("takes one team of each pot per group and never repeats a region", () => {
		for (let seed = 0; seed < 25; seed++) {
			const [a, b] = groups(seed) as [string[], string[]];
			expect([...a, ...b].sort()).toEqual(POTS.flat().sort());
			for (const group of [a, b]) {
				for (const pot of POTS)
					expect(group.filter((team) => pot.includes(team))).toHaveLength(1);
				const region = group.map((team) => team.split("-")[0]);
				expect(new Set(region).size).toBe(4);
			}
		}
	});

	it("#648: each group announces its own part of the draw, with each team's pot", () => {
		const { resolve } = seasonFor("first-stand", [2, 2, 1, 1, 1, 1]);
		for (const stage of ["groupA", "groupB"]) {
			const ready = resolve(stage, 7);
			if (ready.status !== "ready") throw new Error("Group not ready");
			const ids = ready.entrants.map((e) => e.team);
			expect(ready.draw).toEqual({
				kind: "pots",
				tiers: ids.map((team) => ({
					team,
					tier: POTS.findIndex((pot) => pot.includes(team)) + 1,
				})),
				// GSL opening: 1 against 4 and 2 against 3, pot order.
				pairs: [
					[ids[0], ids[3]],
					[ids[1], ids[2]],
				],
				relaxed: [],
			});
		}
	});

	it("rejects pots that do not match the group size", () => {
		const { event } = seasonFor("first-stand", [2, 2, 1, 1, 1, 1]);
		const bad = structuredClone(event);
		for (const stage of bad.stages.slice(0, 2))
			stage.draw = { pots: 2, avoidSameLeague: true };
		const domestic = leagues.map((league) => ({
			id: league,
			kind: "league" as const,
			verified: false,
			tiebreak: [],
			stages: [],
			slots: [],
		}));
		expect(buildStageGraph([...domestic, bad], teams)).toMatchObject({
			ok: false,
		});
	});
});

describe("Worlds Swiss standings (#427)", () => {
	const won = (a: string, b: string, winsA: number, winsB: number) =>
		({ a, b, winsA, winsB }) satisfies SeriesResult;

	it("ranks a 3-1 team above a 3-2 team with a better game difference", () => {
		const parsed = validateFormat(files["../content/real/formats/worlds.json"]);
		if (!parsed.ok) throw new Error("Invalid Worlds format");
		// A goes 3-1 with games 4-3; B goes 3-2 with games 6-4.
		const results = [
			won("A", "X1", 1, 0),
			won("A", "X2", 1, 0),
			won("A", "X3", 0, 2),
			won("A", "X4", 2, 1),
			won("B", "Y1", 1, 0),
			won("B", "Y2", 1, 0),
			won("B", "Y3", 1, 2),
			won("B", "Y4", 1, 2),
			won("B", "Y5", 2, 0),
		];
		const { rows } = computeStandings({
			teams: ["B", "A"],
			opponents: ["X1", "X2", "X3", "X4", "Y1", "Y2", "Y3", "Y4", "Y5"],
			results,
			criteria: parsed.competition.tiebreak,
			cuts: [],
			rootSeed: 7,
			scope: { competition: 6, season: 2026, stage: 1 },
		});
		expect(rows.map((row) => row.team)).toEqual(["A", "B"]);
	});
});
