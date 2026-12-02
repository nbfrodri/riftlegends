import { describe, expect, it } from "vitest";
import {
	careerCommands,
	careerFacts,
	careerQueries,
	competitionCommands,
	competitionQueries,
	decodeFact,
	encodeFact,
	parseCommand,
	parseQuery,
} from "../index";

// The career catalog (plan 13, P1): `career.create` plus the season's kinds,
// with the very schemas the season and the draft flow use (E4).

const create = (payload: object) =>
	parseCommand(careerCommands, {
		v: 1,
		kind: "career.create",
		sessionId: 1,
		expectedPosition: 0,
		payload,
	});

describe("the career catalog", () => {
	const shared = (kinds: object) =>
		Object.keys(kinds).filter((kind) => kind !== "career.create");

	it.each(shared(careerCommands.kinds))("%s is the season's schema", (kind) => {
		const career: Record<string, unknown> = careerCommands.kinds;
		const season: Record<string, unknown> = competitionCommands.kinds;
		expect(career[kind]).toBe(season[kind]);
	});

	it.each(
		shared(careerQueries.kinds).filter((kind) => !kind.startsWith("career.")),
	)("the query %s is the season's schema", (kind) => {
		const career: Record<string, unknown> = careerQueries.kinds;
		const season: Record<string, unknown> = competitionQueries.kinds;
		expect(career[kind]).toBe(season[kind]);
	});

	it("runs the season's commands and the draft flow, but creates no other season", () => {
		expect(Object.keys(careerCommands.kinds)).toEqual(
			expect.arrayContaining([
				"career.create",
				"season.playDay",
				"season.playSeries",
				"season.simulateSeries",
				"draft.pick",
				"match.play",
			]),
		);
		for (const kind of ["season.create", "tournament.create", "series.start"])
			expect(Object.keys(careerCommands.kinds)).not.toContain(kind);
		for (const kind of [
			"season.exhibition",
			"tournament.preset",
			"tournament.check",
		])
			expect(Object.keys(careerQueries.kinds)).not.toContain(kind);
	});
});

describe("career.create (C1)", () => {
	it("takes a team and a seed, with the real content by default", () => {
		const parsed = create({ team: "T1", seed: 9 });
		expect(parsed.ok && parsed.command.payload).toEqual({
			team: "T1",
			content: "real",
			seed: 9,
		});
		expect(create({ team: "forge", content: "fictional", seed: 0 }).ok).toBe(
			true,
		);
	});

	it.each([
		["no team", { seed: 1 }],
		["an empty team", { team: "", seed: 1 }],
		["an unknown content set", { team: "T1", content: "beta", seed: 1 }],
		["a seed out of 32 bits", { team: "T1", seed: 2 ** 32 }],
		["a field it does not know", { team: "T1", seed: 1, year: 2027 }],
	])("rejects %s", (_case, payload) => {
		expect(create(payload).ok).toBe(false);
	});
});

describe("career.created", () => {
	const fact = {
		type: "career.created",
		position: 0,
		team: "T1",
		content: "real",
		seed: 9,
		gameVersion: "0.1.0",
		contentVersion: 123456,
		simVersion: 28,
		schemaVersion: 1,
	};

	it("carries the four versions and reads back from its canonical bytes", () => {
		expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
	});

	it("needs every version", () => {
		const { gameVersion: _, ...noGame } = fact;
		expect(careerFacts.schema.safeParse(noGame).success).toBe(false);
		expect(
			careerFacts.schema.safeParse({ ...fact, simVersion: 0 }).success,
		).toBe(false);
	});
});

describe("the board's objectives (plan 14, O1 and O3)", () => {
	const set = {
		type: "career.objectivesSet",
		position: 3,
		leagueRank: 2,
		leagueSize: 10,
		objectives: [
			{
				id: "LCK/winter",
				kind: "placement",
				competition: "LCK",
				split: "winter",
				target: "final",
			},
			{
				id: "fictional",
				kind: "placement",
				competition: "rift-league",
				target: "notLast",
			},
			{ id: "qualify", kind: "qualify", to: ["msi", "worlds"] },
		],
	};
	const placement = {
		type: "career.objectiveResolved",
		position: 40,
		objective: "LCK/winter",
		met: false,
		placement: 3,
	};
	const qualify = {
		type: "career.objectiveResolved",
		position: 41,
		objective: "qualify",
		met: true,
		qualified: "msi",
	};

	it.each([
		["the objectives", set],
		["a placement verdict", placement],
		["a qualification verdict", qualify],
		["a missed qualification", { ...qualify, met: false, qualified: null }],
	])("reads back %s from its canonical bytes", (_case, fact) => {
		expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
	});

	it.each([
		[
			"an unknown target",
			{ ...set, objectives: [{ ...set.objectives[0], target: "win" }] },
		],
		[
			"an unknown split",
			{ ...set, objectives: [{ ...set.objectives[0], split: "autumn" }] },
		],
		[
			"a qualification to nowhere",
			{ ...set, objectives: [{ id: "q", kind: "qualify", to: [] }] },
		],
		["a rank outside the league", { ...set, leagueRank: 11 }],
		["a placement of zero", { ...placement, placement: 0 }],
	])("rejects %s", (_case, fact) => {
		expect(careerFacts.schema.safeParse(fact).success).toBe(false);
	});
});

describe("the career's own queries (plan 14, E1 and I1)", () => {
	const query = (kind: string, params: object) =>
		parseQuery(careerQueries, { v: 1, sessionId: 1, kind, params });

	it("reads the overview without parameters", () => {
		expect(query("career.overview", {}).ok).toBe(true);
		expect(query("career.overview", { team: "T1" }).ok).toBe(false);
	});

	it("lists the teams of a content set, the real one by default", () => {
		const parsed = query("career.teams", {});
		expect(parsed.ok && parsed.query.params).toEqual({ content: "real" });
		expect(query("career.teams", { content: "fictional" }).ok).toBe(true);
		expect(query("career.teams", { content: "beta" }).ok).toBe(false);
	});
});
