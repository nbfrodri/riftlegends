import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stageWindows } from "./calendar-windows";
import { eventPlaces } from "./region-seats";
import {
	buildSeason,
	clubs,
	finished,
	fixedByeFormats,
	lastStage,
	named,
	realFormats,
	seasonGraph,
	team,
} from "./region-seats.fixtures";
import { stageDestinations } from "./stage-destinations";
import { stageEntries } from "./stage-entries";
import { type StageGraph, stageKey } from "./stage-model";

// Plan 12, step 4 (#2035): the second team of the region that wins First Stand
// skips the MSI play-in.

const FIRST_STAND_FINAL = stageKey({
	competition: "first-stand",
	stage: "knockout",
});
const LEAGUES = [...clubs.keys()];
/** The leagues with two teams at the MSI: the others send one. */
const PAIRS = LEAGUES.filter((league) => league !== "CBLOL");

/** The leagues' stages that give places at the MSI, and First Stand once played. */
function resultsOf(graph: StageGraph, firstStand?: readonly string[]) {
	const results = new Map(
		LEAGUES.map((league) => [
			lastStage(graph, league, "msi"),
			finished((clubs.get(league) ?? []).slice(0, 6)),
		]),
	);
	if (firstStand) results.set(FIRST_STAND_FINAL, finished(firstStand));
	return results;
}

function listed(
	graph: StageGraph,
	stage: string,
	results: ReturnType<typeof resultsOf>,
) {
	const node = graph.nodes.get(stageKey({ competition: "msi", stage }));
	if (!node) throw new Error(`The MSI has no ${stage}`);
	return stageEntries(graph, node, results);
}

/** The entries of the play-in, and those of the bracket without its winner. */
function msi(graph: StageGraph, firstStand: readonly string[]) {
	const entriesOf = (stage: string, results: ReturnType<typeof resultsOf>) => {
		const list = listed(graph, stage, results);
		if (list.status !== "listed") throw new Error(JSON.stringify(list));
		return list.entries;
	};
	const results = resultsOf(graph, firstStand);
	const playin = entriesOf("playin", results);
	const final = { id: "GF", status: "done", winner: playin[0]?.team };
	const played = new Map(results).set(
		stageKey({ competition: "msi", stage: "playin" }),
		{ bracket: { matches: [final] } } as never,
	);
	const direct = entriesOf("bracket", played).filter(
		({ source }) => source.kind === "qualified",
	);
	return { playin, direct };
}

function field(firstStand: readonly string[]) {
	const { playin, direct } = msi(seasonGraph(), firstStand);
	return {
		playin: playin.map(({ team }) => named(team)),
		direct: direct.map(({ team }) => named(team)),
	};
}

describe("the MSI bye", () => {
	it("stays with the LPL when it wins First Stand, with the entries of before", () => {
		const firstStand = [team("LPL", 2), team("LEC", 1), team("LCK", 1)];
		expect(msi(seasonGraph(), firstStand)).toEqual(
			msi(seasonGraph(fixedByeFormats), firstStand),
		);
		expect(field(firstStand)).toEqual({
			playin: ["LEC2", "LCK2", "LCS2", "LCP2"],
			direct: ["LPL1", "LEC1", "LCK1", "LCS1", "LCP1", "CBLOL1", "LPL2"],
		});
	});

	it("goes to the region that wins it, and the LPL's second plays the play-in", () => {
		expect(field([team("LCK", 1), team("LPL", 1)])).toEqual({
			playin: ["LPL2", "LEC2", "LCS2", "LCP2"],
			direct: ["LCK1", "LPL1", "LEC1", "LCS1", "LCP1", "CBLOL1", "LCK2"],
		});
	});

	it("goes to the best other region when the CBLOL wins, with one team at the MSI", () => {
		const cblol = team("CBLOL", 1);
		for (const league of PAIRS)
			expect(field([cblol, team(league, 1)])).toEqual(
				field([team(league, 1), cblol]),
			);
		expect(field([cblol, team("LEC", 1)]).direct).toContain("LEC2");
	});

	it("waits for First Stand to end", () => {
		const graph = seasonGraph();
		for (const stage of ["playin", "bracket"])
			expect(listed(graph, stage, resultsOf(graph))).toMatchObject({
				status: "pending",
				waitingFor: expect.arrayContaining([
					{ competition: "first-stand", stage: "knockout" },
				]),
			});
	});

	it("does not follow First Stand in a career with the earlier format", () => {
		const graph = seasonGraph(fixedByeFormats);
		const names = ({ playin, direct }: ReturnType<typeof msi>) =>
			[...playin, ...direct].map(({ team }) => named(team));
		expect(names(msi(graph, [team("LCK", 1)]))).toEqual(
			names(msi(graph, [team("LPL", 1)])),
		);
	});

	it("keeps every seat filled once, whoever wins and qualifies", async () => {
		const graph = seasonGraph();
		// Two teams of the LCK and the LPL and one of the others, any top four.
		const knockout = fc.shuffledSubarray(
			LEAGUES.flatMap((league) =>
				(league === "LCK" || league === "LPL" ? [1, 2] : [1]).map((place) =>
					team(league, place),
				),
			),
			{ minLength: 4, maxLength: 4 },
		);
		await fc.assert(
			fc.property(knockout, (order) => {
				const { playin, direct } = msi(graph, order);
				expect([playin.length, direct.length]).toEqual([4, 7]);
				expect(
					[...playin, ...direct].map(({ team }) => named(team)).sort(),
				).toEqual(
					[
						...LEAGUES.map((league) => `${league}1`),
						...PAIRS.map((league) => `${league}2`),
					].sort(),
				);
				const best = order
					.map((id) => named(id).slice(0, -1))
					.find((league) => PAIRS.includes(league));
				expect(
					direct.map(({ team }) => named(team)).filter((n) => n.endsWith("2")),
				).toEqual([`${best}2`]);
			}),
		);
	});
});

describe("what else reads the places of the MSI", () => {
	it("leads to the MSI from the same places of each league («Destino»)", () => {
		const ref = (graph: StageGraph, league: string) => {
			const rule = graph.awards.get("msi")?.get(league)?.at(-1);
			if (!rule) throw new Error(`${league} has no place at the MSI`);
			return rule.stage;
		};
		for (const firstStand of [undefined, [team("LCK", 1)]])
			for (const league of LEAGUES) {
				const [now, before] = [realFormats, fixedByeFormats].map((formats) => {
					const graph = seasonGraph(formats);
					const outcomes = resultsOf(graph, firstStand);
					const stage = ref(graph, league);
					const { rows } = finished(clubs.get(league) ?? []).standings;
					return stageDestinations({ graph, outcomes }, stage, rows).filter(
						({ competition }) => competition === "msi",
					);
				});
				expect(now).toEqual(before);
				expect(now).toEqual([
					{ from: 1, to: league === "CBLOL" ? 1 : 2, competition: "msi" },
				]);
			}
	});

	it("knows them before First Stand ends: only the seats wait", () => {
		const graph = seasonGraph();
		const before = eventPlaces(graph, "msi", resultsOf(graph));
		expect(before).toEqual(
			eventPlaces(seasonGraph(fixedByeFormats), "msi", new Map()),
		);
		expect(before.decided).toBe(true);
	});

	it("keeps room in the calendar for both seats of every region until then", () => {
		const graph = seasonGraph();
		const possible = (firstStand?: readonly string[]) => {
			const planned = stageWindows(graph, 2026, resultsOf(graph, firstStand));
			if (!planned.windows) throw new Error("no calendar");
			const key = stageKey({ competition: "msi", stage: "playin" });
			return planned.windows.get(key)?.possibleTeams ?? new Set();
		};
		for (const league of PAIRS) expect(possible()).toContain(team(league, 2));
		expect(possible([team("LCK", 1)])).toContain(team("LPL", 2));
		expect(possible([team("LCK", 1)])).not.toContain(team("LCK", 2));
	});
});

it("rejects an MSI whose bye follows a First Stand out of the season", () => {
	expect(
		buildSeason(
			realFormats
				.filter(({ id }) => id !== "first-stand")
				.map((format) => ({
					...format,
					slots: format.slots?.filter(({ to }) => to !== "first-stand"),
				})),
		),
	).toMatchObject({
		ok: false,
		error: { code: "slots-mismatch", params: { competition: "msi" } },
	});
});
