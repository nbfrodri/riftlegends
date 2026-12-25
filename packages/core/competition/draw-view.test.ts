import {
	competitionCommands,
	competitionQueries,
	competitionViews,
	parseCommand,
	parseQuery,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { loadRealContent } from "../content/real";
import { openSession } from "../server/dispatcher";
import { CONTENT_VERSION } from "../version";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "./handlers";

// Plan 33, SV1 to SV9: `competition.draw` rebuilds a draw step by step (#711).

type Fact = Record<string, unknown> & { type: string };
type DrawView = ReturnType<typeof competitionViews.draw.parse>;

const ids = [
	"forge",
	"shoal",
	"breakwater",
	"sunspoke",
	"nightjar",
	"switchyard",
	"longreach",
	"flintwake",
];
const window = { startWeek: 0, weeks: 2, matchDays: 7, maxSeriesPerDay: 4 };
const base = {
	kind: "international",
	verified: false,
	tiebreakerBestOf: 1,
	fearless: "off",
	tiebreak: ["seriesWins", "gameDiff", "headToHead"],
};
const group = (id: string, index: number) => ({
	id,
	window,
	entrants: { kind: "fixed", teams: ids, group: { index, count: 2 } },
	play: { type: "singleElim", size: 4, bestOf: [1, 1] },
	draw: { pots: 4, avoidSameLeague: true },
});
// Like First Stand: two drawn groups, then a drawn bracket of their teams.
const cup = {
	...base,
	id: "cup",
	stages: [
		group("groupA", 1),
		group("groupB", 2),
		{
			id: "bracket",
			window: { ...window, startWeek: 3 },
			entrants: [
				{ kind: "standing", stage: "groupA", from: 1, to: 4 },
				{ kind: "standing", stage: "groupB", from: 1, to: 4 },
			],
			play: { type: "singleElim", size: 8, bestOf: [1, 1, 1] },
			draw: {
				tiers: [
					[1, 5],
					[2, 6],
					[3, 7],
					[4, 8],
				],
				meet: [
					[1, 4],
					[2, 3],
				],
				avoid: ["regionHalf"],
			},
		},
	],
};
// A Swiss of eight to 2 wins or 2 losses, then quarters drawn by balance.
// `swiss` draws its round 1 by pots, like Worlds, and may avoid the region.
const swissCup = (
	tiers: number[][],
	meet: number[][],
	swiss: { pots?: number; avoid?: string[] } = {},
) => ({
	...base,
	id: "swiss-cup",
	stages: [
		{
			id: "swiss",
			window,
			entrants: { kind: "fixed", teams: ids },
			play: {
				type: "swiss",
				size: 8,
				wins: 2,
				losses: 2,
				bestOf: 1,
				decisiveBestOf: 1,
				round1: "pots",
				avoid: swiss.avoid ?? [],
			},
			...(swiss.pots && { draw: { pots: swiss.pots } }),
		},
		{
			id: "knockout",
			window: { ...window, startWeek: 3 },
			entrants: { kind: "standing", stage: "swiss", from: 1, to: 4 },
			play: { type: "singleElim", size: 4, bestOf: [1, 1] },
			draw: { tiers, meet, avoid: [] },
		},
	],
});

const distinct = ids.map((id, rank) => ({
	id,
	competition: `L${rank}`,
	region: `R${rank}`,
	rank: rank + 1,
}));
// Five of one region: neither the groups nor the bracket halves keep them apart.
const crowded = distinct.map((team, rank) =>
	rank < 5 ? { ...team, competition: "L0", region: "R0" } : team,
);

function core(
	content = {
		draft: packagedDraftContent,
		match: packagedMatchContent,
		version: CONTENT_VERSION,
	},
) {
	let session = openSession<SeasonSession>(
		1,
		seasonStateWith(function* () {
			yield {
				content: content.draft,
				match: content.match,
				version: content.version,
			};
		}),
	);
	const send = (kind: string, payload: object): Fact[] => {
		const parsed = parseCommand(competitionCommands, {
			v: 1,
			sessionId: 1,
			kind,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const handled = seasonDispatcher.handle(session, parsed.command);
		if (!handled.response.ok)
			throw new Error(`${kind}: ${JSON.stringify(handled.response.error)}`);
		session = handled.session;
		return handled.response.facts as Fact[];
	};
	const ask = (kind: string, params: object) => {
		const parsed = parseQuery(competitionQueries, {
			v: 1,
			sessionId: 1,
			kind,
			params,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		return seasonDispatcher.query(session, parsed.query);
	};
	const draw = (competition: string, stage: string): DrawView => {
		const result = ask("competition.draw", { competition, stage });
		if (!result.ok) throw new Error(JSON.stringify(result.error));
		return competitionViews.draw.parse(result.view);
	};
	const view = (kind: string, params: object = {}) => {
		const result = ask(kind, params);
		if (!result.ok) throw new Error(JSON.stringify(result.error));
		return result.view;
	};
	/** Plays day after day until `until` holds or the season ends. */
	const play = (until: (facts: Fact[]) => boolean = () => false) => {
		const facts: Fact[] = [];
		for (;;) {
			const { day } = competitionViews.overview.parse(view("season.overview"));
			if (day === null || until(facts)) return facts;
			facts.push(...send("season.playDay", { day }));
		}
	};
	return { send, ask, draw, view, play, position: () => session.position };
}

const create = (competition: object, teams = distinct, seed = 42) => {
	const c = core();
	const facts = c.send("season.create", {
		year: 2026,
		seed,
		teams,
		competitions: [competition],
	});
	return { ...c, facts };
};

/** Where every team stands once all the steps are taken. */
function finalLayout({ steps, destinations }: DrawView) {
	const layout = new Map(
		destinations.map(({ id, size }) => [id, Array<string>(size).fill("")]),
	);
	for (const { team, destination, slot } of steps) {
		const row = layout.get(destination) as string[];
		expect(row[slot]).toBe("");
		row[slot] = team;
	}
	return layout;
}

const firstRound = (
	bracket: ReturnType<typeof competitionViews.bracket.parse>,
) =>
	bracket.matches
		.filter(({ side, round }) => side === "upper" && round === 1)
		.map(({ id, teamA, teamB }) => ({ id, teams: [teamA, teamB] }));

describe("competition.draw", () => {
	it("SV1: a drawn group stage tells its pots, groups, steps and relaxed rules", () => {
		const { draw } = create(cup);
		const view = draw("cup", "groupA");
		expect(view).toMatchObject({
			stage: "groupA",
			stages: ["groupA", "groupB"],
			kind: "groups",
			rule: { avoidSameLeague: true },
			origins: [
				{ number: 1, teams: ["forge", "shoal"] },
				{ number: 2, teams: ["breakwater", "sunspoke"] },
				{ number: 3, teams: ["nightjar", "switchyard"] },
				{ number: 4, teams: ["longreach", "flintwake"] },
			],
			destinations: [
				{ id: "groupA", size: 4 },
				{ id: "groupB", size: 4 },
			],
			relaxed: [],
		});
		expect(view.steps).toHaveLength(8);
	});

	it("SV1: a stage without a draw, an unknown stage or one whose teams are not known yet is an invalid-stage-ref", () => {
		const { ask } = create(cup);
		for (const stage of ["bracket", "final"])
			expect(ask("competition.draw", { competition: "cup", stage })).toEqual({
				ok: false,
				error: {
					code: "invalid-stage-ref",
					params: { competition: "cup", stage },
				},
			});
		const swiss = create(
			swissCup(
				[
					[1, 2],
					[3, 4],
				],
				[[1, 2]],
			),
		);
		expect(
			swiss.ask("competition.draw", {
				competition: "swiss-cup",
				stage: "swiss",
			}),
		).toMatchObject({
			ok: false,
			error: { code: "invalid-stage-ref" },
		});
		expect(
			core().ask("competition.draw", { competition: "cup", stage: "groupA" }),
		).toMatchObject({
			ok: false,
			error: { code: "invalid-stage-ref" },
		});
	});

	it("SV1 and SV2: a drawn bracket tells its tiers and first-round series, and its last step leaves the drawn pairs", () => {
		const season = create(cup);
		const facts = season.play((all) =>
			all.some(({ type }) => type === "competition.drawn"),
		);
		const drawn = facts.find(
			({ type }) => type === "competition.drawn",
		) as Fact & {
			pairs: [string, string][];
			relaxed: string[];
		};
		const view = season.draw("cup", "bracket");
		expect(view).toMatchObject({
			stage: "bracket",
			stages: ["bracket"],
			kind: "pairs",
			rule: {
				meet: [
					[1, 4],
					[2, 3],
				],
				avoid: ["regionHalf"],
			},
			relaxed: drawn.relaxed,
		});
		expect(
			view.origins.map(({ number, teams }) => [number, teams.length]),
		).toEqual([
			[1, 2],
			[2, 2],
			[3, 2],
			[4, 2],
		]);
		const series = firstRound(
			competitionViews.bracket.parse(
				season.view("competition.bracket", {
					competition: "cup",
					stage: "bracket",
				}),
			),
		);
		expect(view.destinations.map(({ id }) => id).sort()).toEqual(
			series.map(({ id }) => id).sort(),
		);
		const layout = finalLayout(view);
		expect(view.destinations.map(({ id }) => layout.get(id))).toEqual(
			drawn.pairs,
		);
		for (const { id, teams } of series) expect(layout.get(id)).toEqual(teams);
	});

	it("SV2: the last step of a group draw leaves the teams of each group stage", () => {
		for (const teams of [distinct, crowded]) {
			const season = create(cup, teams, 9);
			const layout = finalLayout(season.draw("cup", "groupA"));
			for (const stage of ["groupA", "groupB"]) {
				const bracket = competitionViews.bracket.parse(
					season.view("competition.bracket", { competition: "cup", stage }),
				);
				const drawnTeams = firstRound(bracket).flatMap(({ teams }) => teams);
				expect([...(layout.get(stage) ?? [])].sort()).toEqual(
					[...drawnTeams].sort(),
				);
			}
		}
	});

	it("SV4: asking does not change the facts of a season", () => {
		const quiet = create(cup, crowded, 5);
		const asked = create(cup, crowded, 5);
		const quietFacts = [...quiet.facts, ...quiet.play()];
		const askedFacts = [...asked.facts];
		for (;;) {
			const { day } = competitionViews.overview.parse(
				asked.view("season.overview"),
			);
			if (day === null) break;
			for (const stage of ["groupA", "groupB", "bracket"]) {
				const position = asked.position();
				const first = asked.ask("competition.draw", {
					competition: "cup",
					stage,
				});
				expect(
					asked.ask("competition.draw", { competition: "cup", stage }),
				).toEqual(first);
				expect(asked.position()).toBe(position);
			}
			askedFacts.push(...asked.send("season.playDay", { day }));
		}
		expect(JSON.stringify(askedFacts)).toBe(JSON.stringify(quietFacts));
	});

	it("SV6: the teams of each pot follow the entry places, whatever the result", () => {
		const views = [1, 2, 3, 4, 5, 6].map((seed) =>
			create(cup, distinct, seed).draw("cup", "groupA"),
		);
		const steps = new Set(views.map(({ steps }) => JSON.stringify(steps)));
		expect(steps.size).toBeGreaterThan(1);
		for (const view of views) expect(view.origins).toEqual(views[0]?.origins);
	});

	it("SV7: both group stages give the same ceremony, owned by the first one", () => {
		const { draw } = create(cup, crowded);
		expect(draw("cup", "groupB")).toEqual(draw("cup", "groupA"));
	});

	it("SV8: a tier carries the Swiss balance when all its teams share it", () => {
		const until = (facts: Fact[]) =>
			facts.some(({ type }) => type === "competition.drawn");
		const shared = create(
			swissCup(
				[
					[1, 2],
					[3, 4],
				],
				[[1, 2]],
			),
		);
		shared.play(until);
		expect(shared.draw("swiss-cup", "knockout").origins).toEqual([
			expect.objectContaining({ number: 1, record: { wins: 2, losses: 0 } }),
			expect.objectContaining({ number: 2, record: { wins: 2, losses: 1 } }),
		]);
		const mixed = create(swissCup([[1], [2, 3, 4]], []));
		mixed.play(until);
		const [first, second] = mixed.draw("swiss-cup", "knockout").origins;
		expect(first).toMatchObject({ number: 1, record: { wins: 2, losses: 0 } });
		expect(second).toMatchObject({ number: 2 });
		expect(second).not.toHaveProperty("record");
	});

	it("SV9: each relaxed rule goes on one step, and none without relaxed rules", () => {
		const clean = create(cup, distinct);
		clean.play((facts) =>
			facts.some(({ type }) => type === "competition.drawn"),
		);
		const tight = create(cup, crowded);
		tight.play((facts) =>
			facts.some(({ type }) => type === "competition.drawn"),
		);
		for (const stage of ["groupA", "bracket"]) {
			const calm = clean.draw("cup", stage);
			expect(calm.relaxed).toEqual([]);
			expect(calm.steps.some((step) => "relaxed" in step)).toBe(false);
			const view = tight.draw("cup", stage);
			expect(view.relaxed).toEqual([
				stage === "groupA" ? "league" : "regionHalf",
			]);
			const marked = view.steps.filter(({ relaxed }) => relaxed);
			expect(marked).toHaveLength(1);
			expect(marked[0]?.relaxed).toEqual(view.relaxed);
		}
	});

	it("SV1: First Stand from the preset rebuilds its groups from the stages", () => {
		const real = loadRealContent();
		const c = core(real);
		c.send("tournament.create", {
			year: 2026,
			seed: 11,
			format: { kind: "preset", preset: "first-stand" },
		});
		const view = c.draw("first-stand", "groupB");
		expect(view).toMatchObject({
			stage: "groupA",
			stages: ["groupA", "groupB"],
			kind: "groups",
			rule: { avoidSameLeague: true },
		});
		expect(view.origins.map(({ teams }) => teams.length)).toEqual([2, 2, 2, 2]);
		expect(view.steps.map(({ origin }) => origin)).toEqual([
			1, 1, 2, 2, 3, 3, 4, 4,
		]);
		const layout = finalLayout(view);
		for (const stage of ["groupA", "groupB"]) {
			const bracket = competitionViews.bracket.parse(
				c.view("competition.bracket", { competition: "first-stand", stage }),
			);
			expect([...(layout.get(stage) ?? [])].sort()).toEqual(
				firstRound(bracket)
					.flatMap(({ teams }) => teams)
					.sort(),
			);
		}
	});
});

// Plan 33, #717: the Worlds play-in and the round 1 of its Swiss by pots.
const drawnSwiss = (avoid: string[] = []) =>
	swissCup(
		[
			[1, 2],
			[3, 4],
		],
		[[1, 2]],
		{ pots: 4, avoid },
	);

type Paired = Fact & {
	round: number;
	pairs: [string, string][];
	relaxed: string[];
};
const round1 = (facts: Fact[], stage = "swiss") =>
	facts.find(
		(fact) =>
			fact.type === "competition.paired" &&
			fact.stage === stage &&
			fact.round === 1,
	) as Paired | undefined;

/** Every team placed once, from its own pot or tier (SV3). */
function placedOnce(view: DrawView) {
	const teams = view.steps.map(({ team }) => team);
	expect(new Set(teams).size).toBe(teams.length);
	expect([...teams].sort()).toEqual(
		view.origins.flatMap((origin) => origin.teams).sort(),
	);
	for (const { team, origin } of view.steps)
		expect(
			view.origins.find(({ number }) => number === origin)?.teams,
		).toContain(team);
}

describe("competition.draw of a Swiss by pots", () => {
	it("SV1: a Swiss drawn by pots tells its pots, its round-1 series, steps and relaxed rules", () => {
		const { draw } = create(drawnSwiss());
		const view = draw("swiss-cup", "swiss");
		expect(view).toMatchObject({
			stage: "swiss",
			stages: ["swiss"],
			kind: "pairs",
			rule: {
				meet: [
					[1, 4],
					[2, 3],
				],
				avoid: [],
			},
			origins: [
				{ number: 1, teams: ["forge", "shoal"] },
				{ number: 2, teams: ["breakwater", "sunspoke"] },
				{ number: 3, teams: ["nightjar", "switchyard"] },
				{ number: 4, teams: ["longreach", "flintwake"] },
			],
			destinations: [1, 2, 3, 4].map((n) => ({ id: `swiss-1-${n}`, size: 2 })),
			relaxed: [],
		});
		expect(view.steps).toHaveLength(8);
	});

	it("SV2: the last step leaves the round-1 pairs of competition.paired, before and after round 1 is played", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 2 ** 32 - 1 }),
				fc.boolean(),
				(seed, tight) => {
					const season = create(
						drawnSwiss(["region"]),
						tight ? crowded : distinct,
						seed,
					);
					const paired = round1(season.facts);
					expect(paired).toBeDefined();
					const expected = (view: DrawView) => {
						const layout = finalLayout(view);
						expect(view.destinations.map(({ id }) => layout.get(id))).toEqual(
							paired?.pairs,
						);
						expect(view.relaxed).toEqual(paired?.relaxed);
					};
					expected(season.draw("swiss-cup", "swiss"));
					season.play((facts) =>
						facts.some(
							(fact) => fact.type === "competition.paired" && fact.round === 2,
						),
					);
					expected(season.draw("swiss-cup", "swiss"));
				},
			),
			{ numRuns: 12 },
		);
	});

	it("SV3: each team leaves its own pot in one step, pot 1 against 4 before 2 against 3", () => {
		const view = create(drawnSwiss(), distinct, 3).draw("swiss-cup", "swiss");
		placedOnce(view);
		expect(view.steps.map(({ origin }) => origin)).toEqual([
			1, 4, 1, 4, 2, 3, 2, 3,
		]);
	});

	it("SV4: asking does not change the facts of a season with a drawn Swiss", () => {
		const quiet = create(drawnSwiss(["region"]), crowded, 5);
		const asked = create(drawnSwiss(["region"]), crowded, 5);
		const quietFacts = [...quiet.facts, ...quiet.play()];
		const askedFacts = [...asked.facts];
		for (;;) {
			const { day } = competitionViews.overview.parse(
				asked.view("season.overview"),
			);
			if (day === null) break;
			const position = asked.position();
			const first = asked.ask("competition.draw", {
				competition: "swiss-cup",
				stage: "swiss",
			});
			expect(
				asked.ask("competition.draw", {
					competition: "swiss-cup",
					stage: "swiss",
				}),
			).toEqual(first);
			expect(asked.position()).toBe(position);
			askedFacts.push(...asked.send("season.playDay", { day }));
		}
		expect(JSON.stringify(askedFacts)).toBe(JSON.stringify(quietFacts));
	});

	it("SV9: a Swiss that pairs one region goes on the step that breaks it, and none without it", () => {
		const calm = create(drawnSwiss(["region"]), distinct).draw(
			"swiss-cup",
			"swiss",
		);
		expect(calm.relaxed).toEqual([]);
		expect(calm.steps.some((step) => "relaxed" in step)).toBe(false);
		// Five of one region in eight: pot 2 against 3 cannot keep them apart.
		const tight = create(drawnSwiss(["region"]), crowded);
		const view = tight.draw("swiss-cup", "swiss");
		expect(view.relaxed).toEqual(["region"]);
		const marked = view.steps.flatMap((step, index) =>
			step.relaxed ? [{ index, step }] : [],
		);
		expect(marked).toHaveLength(1);
		expect(marked[0]?.step.relaxed).toEqual(["region"]);
		// The step is the second team of a series of two teams of one region.
		const { index = 0, step } = marked[0] ?? {};
		const rival = view.steps.find(
			(other, at) => at < index && other.destination === step?.destination,
		);
		const regionOf = new Map(crowded.map(({ id, region }) => [id, region]));
		expect(regionOf.get(rival?.team ?? "")).toBe(
			regionOf.get(step?.team ?? ""),
		);
	});
});

describe("competition.draw of Worlds", () => {
	const worlds = (seed: number) => {
		const c = core(loadRealContent());
		const facts = c.send("tournament.create", {
			year: 2026,
			seed,
			format: { kind: "preset", preset: "worlds" },
		});
		return { ...c, facts };
	};

	it("SV1 to SV3: the play-in is one tier of four into two series, the better seed first", () => {
		const season = worlds(11);
		const view = season.draw("worlds", "playin");
		expect(view).toMatchObject({
			stage: "playin",
			stages: ["playin"],
			kind: "pairs",
			rule: { meet: [], avoid: [] },
			relaxed: [],
		});
		expect(view.origins).toHaveLength(1);
		expect(view.origins[0]?.teams).toHaveLength(4);
		expect(view.destinations).toHaveLength(2);
		placedOnce(view);
		const series = firstRound(
			competitionViews.bracket.parse(
				season.view("competition.bracket", {
					competition: "worlds",
					stage: "playin",
				}),
			),
		);
		const layout = finalLayout(view);
		for (const { id, teams } of series) expect(layout.get(id)).toEqual(teams);
		expect(
			view.steps.map(({ destination, slot }) => [destination, slot]),
		).toEqual(
			view.destinations.flatMap(({ id }) => [
				[id, 0],
				[id, 1],
			]),
		);
	});

	it("SV1 to SV3: once the play-in ends, the Swiss draws sixteen teams from four pots into eight series", () => {
		const season = worlds(11);
		expect(
			season.ask("competition.draw", { competition: "worlds", stage: "swiss" }),
		).toMatchObject({ ok: false, error: { code: "invalid-stage-ref" } });
		const facts = season.play((all) => round1(all) !== undefined);
		const paired = round1(facts);
		const view = season.draw("worlds", "swiss");
		const pots = view.origins.map(({ teams }) => teams.length);
		expect(pots).toEqual([4, 4, 4, 4]);
		expect(view).toMatchObject({
			stage: "swiss",
			kind: "pairs",
			rule: {
				meet: [
					[1, 4],
					[2, 3],
				],
				// Round 1 has no earlier round, so no rematch to avoid (#717).
				avoid: ["region"],
			},
			relaxed: paired?.relaxed,
		});
		expect(view.destinations).toHaveLength(8);
		placedOnce(view);
		const layout = finalLayout(view);
		expect(view.destinations.map(({ id }) => layout.get(id))).toEqual(
			paired?.pairs,
		);
	});
});

describe("season.overview draws", () => {
	type Overview = ReturnType<typeof competitionViews.overview.parse>;
	const drawsOf = (overview: Overview, competition: string) =>
		overview.competitions.find(({ id }) => id === competition)?.draws;
	const overviewOf = (season: { view: (kind: string) => unknown }) =>
		competitionViews.overview.parse(season.view("season.overview"));

	it("SV10: each draw is waiting until its teams are known and ready after", () => {
		const season = create(cup);
		expect(drawsOf(overviewOf(season), "cup")).toEqual([
			{ stage: "groupA", stages: ["groupA", "groupB"], status: "ready" },
			{ stage: "bracket", stages: ["bracket"], status: "waiting" },
		]);
		season.play((all) => all.some(({ type }) => type === "competition.drawn"));
		expect(drawsOf(overviewOf(season), "cup")).toEqual([
			{ stage: "groupA", stages: ["groupA", "groupB"], status: "ready" },
			{ stage: "bracket", stages: ["bracket"], status: "ready" },
		]);
	});

	it("SV10: a Swiss drawn by pots is a draw too, ready once its round 1 is paired", () => {
		expect(drawsOf(overviewOf(create(drawnSwiss())), "swiss-cup")).toEqual([
			{ stage: "swiss", stages: ["swiss"], status: "ready" },
			{ stage: "knockout", stages: ["knockout"], status: "waiting" },
		]);
		const real = core(loadRealContent());
		real.send("tournament.create", {
			year: 2026,
			seed: 11,
			format: { kind: "preset", preset: "worlds" },
		});
		expect(drawsOf(overviewOf(real), "worlds")).toEqual([
			{ stage: "playin", stages: ["playin"], status: "ready" },
			{ stage: "swiss", stages: ["swiss"], status: "waiting" },
			{ stage: "knockout", stages: ["knockout"], status: "waiting" },
		]);
		real.play((all) => round1(all) !== undefined);
		expect(drawsOf(overviewOf(real), "worlds")).toEqual([
			{ stage: "playin", stages: ["playin"], status: "ready" },
			{ stage: "swiss", stages: ["swiss"], status: "ready" },
			{ stage: "knockout", stages: ["knockout"], status: "waiting" },
		]);
	});

	it("SV10: a draw is ready exactly when competition.draw answers it", () => {
		const season = create(drawnSwiss());
		const seen = new Set<string>();
		for (;;) {
			const overview = overviewOf(season);
			for (const { stage, status } of drawsOf(overview, "swiss-cup") ?? []) {
				seen.add(status);
				const answer = season.ask("competition.draw", {
					competition: "swiss-cup",
					stage,
				});
				expect(answer.ok).toBe(status === "ready");
			}
			if (overview.day === null) break;
			season.send("season.playDay", { day: overview.day });
		}
		expect([...seen].sort()).toEqual(["ready", "waiting"]);
	});

	it("SV10: a competition without draws lists none", () => {
		const league = {
			...base,
			id: "league",
			stages: [
				{
					id: "regular",
					window,
					entrants: { kind: "fixed", teams: ids },
					play: { type: "singleElim", size: 8, bestOf: [1, 1, 1] },
				},
			],
		};
		expect(drawsOf(overviewOf(create(league)), "league")).toEqual([]);
	});

	it("SV10: asking again changes nothing", () => {
		const season = create(cup, crowded, 5);
		season.play((all) => all.some(({ type }) => type === "competition.drawn"));
		const position = season.position();
		const first = season.view("season.overview");
		expect(season.view("season.overview")).toEqual(first);
		expect(season.position()).toBe(position);
	});
});
