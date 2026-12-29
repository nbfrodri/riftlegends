import { describe, expect, it } from "vitest";
import {
	careerCommands,
	careerFacts,
	careerQueries,
	careerSessionCommands,
	careerSessionQueries,
	competitionCommands,
	competitionQueries,
	decodeFact,
	ERROR_CODES,
	encodeFact,
	parseCommand,
	parseQuery,
} from "../index";

// The career catalog (plan 13, P1): `career.create` plus the season's kinds,
// with the very schemas the season and the draft flow use (E4), and the
// career's own `staff.`, `finance.`, `market.`, `contract.`, `search.` and `dilemma.`
// (plans 17, 29, 30, 55 and 58).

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
		Object.keys(kinds).filter(
			(kind) =>
				!/^(career|staff|finance|market|contract|dilemma|search)\./.test(kind),
		);

	// `season.playDay` also takes the days of the offseason (#1741), below.
	it.each(
		shared(careerCommands.kinds).filter((kind) => kind !== "season.playDay"),
	)("%s is the season's schema", (kind) => {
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

	it("runs the season's commands and the draft flow, and opens only its own next season", () => {
		expect(Object.keys(careerCommands.kinds)).toEqual(
			expect.arrayContaining([
				"career.create",
				"career.nextSeason",
				"search.start",
				"search.cancel",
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
			sacking: true,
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

describe("the sacking option (plan 14 §6, D1 and D11)", () => {
	it("is on when the command leaves it out, and can be turned off", () => {
		const off = create({ team: "T1", seed: 1, sacking: false });
		expect(off.ok && off.command.payload).toMatchObject({ sacking: false });
	});

	it.each([
		["a number", 1],
		["a string", "true"],
		["null", null],
	])("rejects %s", (_case, sacking) => {
		expect(create({ team: "T1", seed: 1, sacking })).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "payload.sacking" } },
		});
	});

	it("reaches the session's career.create too", () => {
		const parsed = parseCommand(careerSessionCommands, {
			v: 1,
			kind: "career.create",
			sessionId: 1,
			expectedPosition: 0,
			payload: { team: "T1", seed: 1, name: "A", ironman: false },
		});
		expect(parsed.ok && parsed.command.payload).toMatchObject({
			sacking: true,
		});
	});

	it("has one command to turn it on, for careers saved before it, and none to turn it off", () => {
		const kinds = Object.keys(careerCommands.kinds);
		expect(kinds).toContain("career.enableSacking");
		expect(kinds.filter((kind) => /sacking/i.test(kind))).toEqual([
			"career.enableSacking",
		]);
		const enable = parseCommand(careerCommands, {
			v: 1,
			kind: "career.enableSacking",
			sessionId: 1,
			expectedPosition: 3,
			payload: {},
		});
		expect(enable.ok).toBe(true);
	});

	it("is recorded in career.created, which older careers do not have", () => {
		const fact = {
			type: "career.created",
			position: 0,
			id: "c1",
			team: "T1",
			content: "real",
			seed: 1,
			gameVersion: "0.1.0",
			contentVersion: 1,
			simVersion: 1,
			schemaVersion: 1,
		};
		expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		expect(
			careerFacts.schema.safeParse({ ...fact, sacking: false }).success,
		).toBe(true);
		expect(
			careerFacts.schema.safeParse({ ...fact, sacking: "no" }).success,
		).toBe(false);
	});

	it("records turning it on as a fact", () => {
		const fact = { type: "career.sackingEnabled", position: 9 };
		expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
	});
});

describe("season.playDay in a career (plan 17, W6 and W7)", () => {
	const playDay = (day: number) =>
		parseCommand(careerCommands, {
			v: 1,
			kind: "season.playDay",
			sessionId: 1,
			expectedPosition: 0,
			payload: { day },
		}).ok;

	it("takes the days of the offseason, before 1 January", () => {
		expect([-366, -45, -1, 0, 7].map(playDay)).not.toContain(false);
		expect([-367, 0.5, 1_001].map(playDay)).not.toContain(true);
	});
});

describe("career.sacked (plan 14 §6, D7)", () => {
	it("records the season and why, and round-trips", () => {
		const fact = {
			type: "career.sacked",
			position: 9,
			season: 2027,
			reason: "repeated",
		};
		expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
		expect(
			careerFacts.schema.safeParse({ ...fact, reason: "bored" }).success,
		).toBe(false);
	});
});

it("records the AI manager and club that parted at a verdict", () => {
	const fact = {
		type: "career.managerLeft",
		position: 12,
		team: "forge",
		manager: "manager-1",
		reason: "sacked",
	};
	expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
	for (const change of [{ manager: "forge" }, { reason: "grave" }])
		expect(careerFacts.schema.safeParse({ ...fact, ...change }).success).toBe(
			false,
		);
});

it("records who takes a club, and who retires without one (plan 52, §4.5)", () => {
	const valid = (fact: object) =>
		careerFacts.schema.safeParse({ position: 3, ...fact }).success;
	const hired = { type: "career.managerHired", manager: "manager-9" };
	expect(valid({ ...hired, team: "forge" })).toBe(true);
	expect(valid(hired)).toBe(false);
	const left = { type: "career.managerLeft", manager: "manager-9" };
	expect(valid({ ...left, team: "forge", reason: "replaced" })).toBe(true);
	expect(valid({ ...left, reason: "replaced" })).toBe(false);
	expect(valid({ ...left, reason: "retired" })).toBe(true);
	expect(valid({ ...left, team: "forge", reason: "retired" })).toBe(false);
});

describe("career.load (P9)", () => {
	const load = (id: unknown) =>
		parseCommand(careerSessionCommands, {
			v: 1,
			kind: "career.load",
			sessionId: 1,
			expectedPosition: 0,
			payload: { id },
		});

	it("takes the id the host gave the career", () => {
		const id = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";
		const parsed = load(id);
		expect(parsed.ok && parsed.command.payload).toEqual({ id });
	});

	it.each([
		["a path", "careers/other"],
		["a Windows path", "careers\\other"],
		["a parent folder", ".."],
		["a parent folder in the name", "..other"],
		["an empty id", ""],
		["an id too long", "a".repeat(65)],
		["a number", 7],
	])("rejects %s", (_case, id) => {
		expect(load(id)).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "payload.id" } },
		});
	});

	it("is the only kind a career session adds to the core's catalog", () => {
		// `career.create` takes the name and ironman too (#805).
		const {
			"career.load": load,
			"career.create": create,
			...core
		} = careerSessionCommands.kinds;
		const { "career.create": _, ...shared } = careerCommands.kinds;
		expect(load).toBeDefined();
		expect(create).toBeDefined();
		expect(Object.keys(core)).toEqual(Object.keys(shared));
		for (const [kind, schema] of Object.entries(core))
			expect(schema).toBe((shared as Record<string, unknown>)[kind]);
	});
});

describe("career.created", () => {
	const fact = {
		type: "career.created",
		position: 0,
		id: "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b",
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

	it("needs its id and every version", () => {
		const { gameVersion: _, ...noGame } = fact;
		expect(careerFacts.schema.safeParse(noGame).success).toBe(false);
		const { id: __, ...noId } = fact;
		expect(careerFacts.schema.safeParse(noId).success).toBe(false);
		expect(careerFacts.schema.safeParse({ ...fact, id: "../x" }).success).toBe(
			false,
		);
		expect(
			careerFacts.schema.safeParse({ ...fact, simVersion: 0 }).success,
		).toBe(false);
	});
});

describe("career.upgraded", () => {
	const fact = {
		type: "career.upgraded",
		position: 120,
		fromSimVersion: 26,
		simVersion: 28,
		gameVersion: "0.2.0",
	};

	it("carries the rules the career leaves and the ones it takes", () => {
		expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
		const { fromSimVersion: _, ...noFrom } = fact;
		expect(careerFacts.schema.safeParse(noFrom).success).toBe(false);
		expect(
			careerFacts.schema.safeParse({ ...fact, simVersion: 0 }).success,
		).toBe(false);
	});

	it("comes with the error of a career newer than the app", () => {
		expect(ERROR_CODES).toContain("career-too-new");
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

	it("reads the fans of one club (plan 30, U1)", () => {
		expect(query("career.clubFans", { team: "T1" }).ok).toBe(true);
		expect(query("career.clubFans", {}).ok).toBe(false);
	});

	it("asks who manages by one club or one manager, never both (plan 52, V1)", () => {
		expect(query("career.manager", { team: "T1" }).ok).toBe(true);
		expect(query("career.manager", { manager: "manager-3" }).ok).toBe(true);
		expect(query("career.manager", {}).ok).toBe(false);
		expect(
			query("career.manager", { team: "T1", manager: "manager-3" }).ok,
		).toBe(false);
	});
});

describe("the queries of the managers the host answers (plan 52, V1 and V3)", () => {
	const query = (kind: string, params: object) =>
		parseQuery(careerSessionQueries, { v: 1, sessionId: 1, kind, params });

	it("reads the user's trajectory, or the one of a manager by its id", () => {
		expect(query("career.trajectory", {}).ok).toBe(true);
		expect(query("career.trajectory", { manager: "manager-3" }).ok).toBe(true);
		expect(query("career.trajectory", { manager: "../x" }).ok).toBe(false);
	});

	it("reads the managers' news without parameters", () => {
		expect(query("career.managerNews", {}).ok).toBe(true);
		expect(query("career.managerNews", { team: "T1" }).ok).toBe(false);
	});
});
