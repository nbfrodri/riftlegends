import type { Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stageWindows } from "./calendar-windows";
import {
	buildSeason,
	clubs,
	earlierFormats,
	lastStage,
	MSI_FINAL,
	realFormats,
	realMsi,
	resultsOf,
	seasonGraph,
} from "./region-seats.fixtures";
import { stageEntries } from "./season";
import { type StageGraph, stageKey } from "./stage-model";

// Plan 12, extra Worlds places from the MSI (#2032): who goes, by what way,
// and the seat each region takes in the play-in and the pots.

const PLAY_IN_WINNER = {
	matches: [{ id: "GF", status: "done", winner: "play-in", loser: "" }],
};
const team = (league: string, place: number) => {
	const id = clubs.get(league)?.[place - 1];
	if (!id) throw new Error(`${league} has no team ${place}`);
	return id;
};
/** `LCK1` for the best seed of the LCK. */
const named = (id: string) => {
	for (const [league, ids] of clubs)
		if (ids.includes(id)) return `${league}${ids.indexOf(id) + 1}`;
	return id;
};

type Results = ReturnType<typeof resultsOf>;

/** The entry list of a stage of Worlds, or what it still waits for. */
function listed(graph: StageGraph, stage: string, results: Results) {
	const node = graph.nodes.get(stageKey({ competition: "worlds", stage }));
	if (!node) throw new Error(`Worlds has no ${stage}`);
	return stageEntries(graph, node, results);
}

/** The teams of Worlds: the play-in, and the pots of the Swiss without its winner. */
function worlds(graph: StageGraph, results: Results) {
	const teamsOf = (stage: string) => {
		const list = listed(graph, stage, results);
		if (list.status !== "listed") throw new Error(JSON.stringify(list));
		return list.entries;
	};
	const playin = teamsOf("playin");
	const winner = playin[0]?.team;
	const swiss = stageKey({ competition: "worlds", stage: "playin" });
	const [final] = PLAY_IN_WINNER.matches;
	results = new Map(results).set(swiss, {
		bracket: { matches: [{ ...final, winner }] },
	} as never);
	const direct = teamsOf("swiss").filter(
		({ source }) => source.kind === "qualified",
	);
	return {
		playin: playin.map(({ team }) => named(team)),
		swiss: direct.map(({ team }) => named(team)),
		entries: [...playin, ...direct],
	};
}

const leagueOf = (name: string) => name.replace(/\d+$/, "");
const countOf = (names: readonly string[]) => {
	const count: Record<string, number> = {};
	for (const name of names)
		count[leagueOf(name)] = (count[leagueOf(name)] ?? 0) + 1;
	return count;
};
const field = (msi: string[], tables?: Parameters<typeof resultsOf>[2]) => {
	const graph = seasonGraph();
	const { playin, swiss, entries } = worlds(
		graph,
		resultsOf(graph, msi, tables),
	);
	return {
		playin,
		swiss,
		count: countOf([...playin, ...swiss]),
		of: (league: string) =>
			entries
				.map(({ team, source }) => ({
					name: named(team),
					...(source.kind === "qualified" && {
						place: source.place,
						via: source.via,
					}),
				}))
				.filter(({ name }) => leagueOf(name) === league)
				.sort((a, b) => (a.place ?? 0) - (b.place ?? 0)),
	};
};

describe("the two places the MSI gives (W1)", () => {
	it("go to the champion's league and to the best other one", () => {
		const { count } = field([
			team("LEC", 1),
			team("LCS", 1),
			team("LCK", 1),
			team("LPL", 1),
		]);
		expect(count).toEqual({ LCK: 3, LPL: 3, LEC: 4, LCS: 4, LCP: 3, CBLOL: 2 });
	});

	it("skip the second finalist of the champion's own league", () => {
		const { count } = field([team("LCK", 1), team("LCK", 2), team("LCP", 1)]);
		expect(count).toMatchObject({ LCK: 4, LCP: 4, LPL: 3 });
	});

	it("wait for the MSI to end", () => {
		const graph = seasonGraph();
		for (const stage of ["playin", "swiss"])
			expect(listed(graph, stage, resultsOf(graph, undefined))).toMatchObject({
				status: "pending",
				waitingFor: expect.arrayContaining([
					{ competition: "msi", stage: "bracket" },
				]),
			});
	});
});

describe("the place of the MSI champion (W3, W4)", () => {
	const lck = (...places: number[]) => ({
		LCK: places.map((place) => team("LCK", place)),
	});
	const champion = [team("LCK", 6), team("LPL", 1)];

	it("is the last of its league when it finishes below it", () => {
		expect(field(champion, lck(1, 2, 3, 4, 5, 6)).of("LCK")).toEqual([
			{ name: "LCK1", place: 1, via: "direct" },
			{ name: "LCK2", place: 2, via: "direct" },
			{ name: "LCK3", place: 3, via: "direct" },
			{ name: "LCK6", place: 4, via: "champion" },
		]);
	});

	it("goes to the next team when it finishes above it", () => {
		expect(field(champion, lck(1, 6, 2, 3, 4, 5)).of("LCK")).toEqual([
			{ name: "LCK1", place: 1, via: "direct" },
			{ name: "LCK6", place: 2, via: "direct" },
			{ name: "LCK2", place: 3, via: "direct" },
			{ name: "LCK3", place: 4, via: "direct" },
		]);
	});

	it("is lost out of the last stage, and its league keeps it", () => {
		expect(
			field(champion, lck(1, 2, 3, 4, 5, 7))
				.of("LCK")
				.map(({ name }) => name),
		).toEqual(["LCK1", "LCK2", "LCK3", "LCK4"]);
	});

	it("does not save a runner-up region's team", () => {
		const lpl = [1, 2, 3, 4, 5, 6].map((place) => team("LPL", place));
		expect(
			field([team("LCK", 1), team("LPL", 6)], { LPL: lpl })
				.of("LPL")
				.map(({ name }) => name),
		).toEqual(["LPL1", "LPL2", "LPL3", "LPL4"]);
	});

	it("is the third of the CBLOL", () => {
		expect(
			field([team("CBLOL", 5), team("LCK", 1)])
				.of("CBLOL")
				.map(({ name, via }) => [name, via]),
		).toEqual([
			["CBLOL1", "direct"],
			["CBLOL2", "direct"],
			["CBLOL5", "champion"],
		]);
	});
});

describe("the seats of each region (W5, W6)", () => {
	it("W5: with the real MSI of 2026, the entries, pots and play-in of before", () => {
		const msi = realMsi();
		expect(msi.slice(0, 3)).toEqual([
			"Hanwha Life Esports",
			"Bilibili Gaming",
			"LYON (2024 American Team)",
		]);
		const now = seasonGraph();
		const before = seasonGraph(earlierFormats);
		const field = worlds(now, resultsOf(now, msi));
		expect(field).toEqual(worlds(before, resultsOf(before, msi)));
		expect(field.playin).toEqual(["LEC3", "LCP3", "CBLOL2", "LCS3"]);
		expect([0, 4, 8, 12].map((at) => field.swiss.slice(at, at + 4))).toEqual([
			["LCK1", "LPL1", "LCS1", "LEC1"],
			["LCP1", "CBLOL1", "LCK2", "LPL2"],
			["LCS2", "LEC2", "LCK3", "LPL3"],
			["LCP2", "LPL4", "LCK4"],
		]);
	});

	it("W6: the third of the LCK plays the play-in when the LEC takes its place", () => {
		const { playin, swiss } = field([team("LEC", 1), team("LPL", 1)]);
		// The LCK takes the seats of the third region, the first without a place.
		expect(playin).toEqual(["LCS3", "LCP3", "CBLOL2", "LCK3"]);
		expect([0, 4, 8, 12].map((at) => swiss.slice(at, at + 4))).toEqual([
			["LEC1", "LPL1", "LCK1", "LCS1"],
			["LCP1", "CBLOL1", "LEC2", "LPL2"],
			["LCK2", "LCS2", "LEC3", "LPL3"],
			["LCP2", "LPL4", "LEC4"],
		]);
	});

	it("W6: with a place for the CBLOL, the last region fills the seat it leaves", () => {
		const { playin, swiss, count } = field([team("LCK", 1), team("CBLOL", 1)]);
		expect(count).toEqual({ LCK: 4, LPL: 3, LEC: 3, LCS: 3, LCP: 3, CBLOL: 3 });
		expect(playin).toEqual(["LCS3", "LEC3", "LCP3", "LPL3"]);
		expect(swiss.slice(12)).toEqual(["LEC2", "LCP2", "LCK4"]);
	});
});

const LEAGUES = [...clubs.keys()];

it("W2: 19 different teams and one extra place for each of two leagues, whatever the MSI", async () => {
	const graph = seasonGraph();
	const shuffled = (ids: readonly string[]) =>
		fc.shuffledSubarray([...ids], { minLength: ids.length });
	const tables = fc.record(
		Object.fromEntries(
			LEAGUES.map((league) => [
				league,
				shuffled(clubs.get(league) ?? []).map((ids) => ids.slice(0, 6)),
			]),
		),
	);
	// Two teams of each league and one of the CBLOL, in any final order.
	const msi = fc
		.tuple(
			...LEAGUES.map((league) =>
				shuffled(clubs.get(league) ?? []).map((ids) =>
					ids.slice(0, league === "CBLOL" ? 1 : 2),
				),
			),
		)
		.chain((fields) => shuffled(fields.flat()));
	await fc.assert(
		fc.property(msi, tables, (order, finals) => {
			const { playin, swiss, entries } = worlds(
				graph,
				resultsOf(graph, order, finals as Record<string, string[]>),
			);
			expect(playin).toHaveLength(4);
			expect(new Set([...playin, ...swiss]).size).toBe(19);
			const [first, second] = [
				...new Set(order.map((id) => leagueOf(named(id)))),
			];
			const extra = [first, second];
			expect(countOf([...playin, ...swiss])).toEqual(
				Object.fromEntries(
					LEAGUES.map((league) => [
						league,
						(league === "CBLOL" ? 2 : 3) + (extra.includes(league) ? 1 : 0),
					]),
				),
			);
			// The last of each other region plays the play-in.
			const last = new Map<string, { team: string; place: number }>();
			for (const { league, team, source } of entries)
				if (
					source.kind === "qualified" &&
					source.place > (last.get(league)?.place ?? 0)
				)
					last.set(league, { team, place: source.place });
			expect([...playin].sort()).toEqual(
				LEAGUES.filter((league) => !extra.includes(league))
					.map((league) => named(last.get(league)?.team ?? ""))
					.sort(),
			);
		}),
	);
});

describe("formats", () => {
	const editing = (id: string, edit: (format: Competition) => object) =>
		buildSeason(
			realFormats.map((format) => (format.id === id ? edit(format) : format)),
		);
	const mismatch = { ok: false, error: { code: "slots-mismatch" } };

	it("W10: without the field, a career keeps its four places whatever the MSI", () => {
		const graph = seasonGraph(earlierFormats);
		const msi = [team("LEC", 1), team("LCS", 1)];
		for (const results of [resultsOf(graph, msi), resultsOf(graph, undefined)])
			expect(
				countOf([
					...worlds(graph, results).playin,
					...worlds(graph, results).swiss,
				]),
			).toEqual({ LCK: 4, LPL: 4, LEC: 3, LCS: 3, LCP: 3, CBLOL: 2 });
	});

	it("rejects places that do not fill the event", () => {
		expect(
			editing("LEC", (format) => ({
				...format,
				slots: format.slots?.map((slot) =>
					slot.to === "worlds" ? { ...slot, count: 2 } : slot,
				),
			})),
		).toMatchObject(mismatch);
		// The stage that gives the seats is not in the season.
		expect(
			editing("worlds", (format) => ({
				...format,
				seating: { ...format.seating, stage: "final" },
			})),
		).toEqual({
			ok: false,
			error: {
				code: "slots-mismatch",
				params: { competition: "worlds", actual: 17, expected: 19 },
			},
		});
		expect(
			editing("worlds", (format) => ({
				...format,
				seating: {
					...format.seating,
					leagues: format.seating?.leagues.slice(1),
				},
			})),
		).toMatchObject(mismatch);
	});

	it("can move the seats without giving a place, as a bye that follows a result", () => {
		// Every league keeps its places; only the order of the seats changes.
		const formats = earlierFormats.map((format) =>
			format.id === "worlds"
				? {
						...format,
						seating: {
							...realFormats.find(({ id }) => id === "worlds")?.seating,
							extraPlace: false,
						},
					}
				: format,
		);
		const graph = seasonGraph(formats);
		const { playin, swiss } = worlds(
			graph,
			resultsOf(graph, [team("LPL", 1), team("LCK", 1)]),
		);
		expect(playin).toEqual(["LEC3", "LCP3", "CBLOL2", "LCS3"]);
		expect(swiss.slice(0, 2)).toEqual(["LPL1", "LCK1"]);
		expect(swiss.slice(12)).toEqual(["LCP2", "LCK4", "LPL4"]);
	});
});

describe("the calendar (W9)", () => {
	const possible = (msi: string[] | undefined) => {
		const graph = seasonGraph();
		const planned = stageWindows(graph, 2026, resultsOf(graph, msi));
		if (!planned.windows) throw new Error("no calendar");
		return ["playin", "swiss"].flatMap((stage) => [
			...(planned.windows.get(stageKey({ competition: "worlds", stage }))
				?.possibleTeams ?? []),
		]);
	};

	it("keeps room for the fourth of every league until the MSI ends", () => {
		const teams = possible(undefined);
		for (const league of LEAGUES) expect(teams).toContain(team(league, 4));
	});

	it("then only for those that go", () => {
		const teams = possible([team("LEC", 1), team("LCK", 1)]);
		expect(teams).toContain(team("LEC", 4));
		expect(teams).toContain(team("LCK", 4));
		expect(teams).not.toContain(team("LPL", 4));
	});
});

it("Worlds depends on the MSI and on every league", () => {
	const graph = seasonGraph();
	const stage = stageKey({ competition: "worlds", stage: "playin" });
	expect([...(graph.dependencies.get(stage) ?? [])].sort()).toEqual(
		[MSI_FINAL, ...LEAGUES.map((league) => lastStage(graph, league))].sort(),
	);
});
