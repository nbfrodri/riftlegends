import { expect, it } from "vitest";
import { realSeason } from "../competition/season-replay.fixtures";
import { buildStageGraph } from "../competition/stage-graph";
import type { Emitted } from "../server/dispatcher";
import { championRoster, finalPlacings, projectFacts } from "./projections";

const career = { type: "career.created", team: "a" };
const season = (type = "singleElim") => ({
	type: "season.created",
	year: 2026,
	competitions: [
		{ id: "cup", stages: [{ id: "groups" }, { id: "final", play: { type } }] },
	],
});
const game = (player = "one", slot = 0) => ({
	type: "match.ended",
	winner: "a",
	duration: 1500,
	players: Array.from({ length: 10 }, (_, i) => ({
		player: i === slot ? player : `p${i}`,
		team: i < 5 ? "a" : "b",
		champion: `c${i}`,
		rating: i >= 5 ? 100 : 80,
		participation: i === 0 ? 3000 : 6000,
		kills: 2,
		deaths: 1,
		assists: 3,
		gold: 9000,
		damage: 12000,
		vision: 20,
	})),
});
const series = (stage = "final") => ({
	type: "competition.seriesRecorded",
	competition: "cup",
	stage,
	teams: ["a", "b"],
	score: [1, 0],
	winner: "a",
	day: 7,
});
const finish = (stage = "final") => ({
	type: "competition.stageFinished",
	competition: "cup",
	stage,
	standings: [
		{ team: "b", rank: 2, seriesWins: 0, seriesLosses: 1 },
		{ team: "a", rank: 1, seriesWins: 1, seriesLosses: 0 },
		{ team: "bye", rank: 3, seriesWins: 0, seriesLosses: 0 },
	],
});
const fold = (...facts: Emitted[]) =>
	projectFacts(
		null,
		facts.map((f, position) => ({ ...f, position })),
	).rows;

it("skips byes and only awards the last stage, with its own final's MVP (P1, P3, P4)", () => {
	const group = [career, season(), game(), series("groups"), finish("groups")];
	expect(fold(...group).honours).toEqual([]);
	const rows = fold(
		...group,
		game("star", 1),
		game("star", 1),
		{ ...series(), score: [2, 0] },
		finish(),
	);
	expect(rows.placings.map((r) => [r.stage, r.team, r.rank])).toEqual([
		["groups", "b", 2],
		["groups", "a", 1],
		["final", "b", 2],
		["final", "a", 1],
	]);
	expect(rows.honours).toEqual([
		{
			year: 2026,
			competition: "cup",
			team: "a",
			position: 8,
			mvp: {
				player: "star",
				team: "a",
				champions: ["c1", "c1"],
				rating: 800,
				participation: 6000,
				kills: 4,
				deaths: 2,
				assists: 6,
				games: 2,
			},
		},
	]);
	expect(
		fold(career, season("roundRobin"), game(), series(), finish()).honours[0]
			?.mvp,
	).toBeNull();
});
it("orders by the stage graph and shares places across the LPL ladders (P2)", () => {
	const { competitions, teams } = realSeason(5);
	const result = buildStageGraph(competitions, teams);
	if (!result.ok) throw Error(result.error.code);
	const row = (stage: string, team: string, rank: number) => ({
		year: 2026,
		competition: "LPL",
		stage: `split-1-${stage}`,
		team,
		rank,
		position: 0,
	});
	const rows = [
		row("high", "x", 1),
		row("low", "y", 1),
		row("ladder-b", "z", 3),
		row("ladder-a", "x", 3),
		...["a", "b", "c", "d"].map((team, i) => row("playoffs", team, i + 1)),
	];
	expect(finalPlacings(result.graph, rows, 2026, "LPL")).toEqual([
		{ team: "a", from: 1, to: 1 },
		{ team: "b", from: 2, to: 2 },
		{ team: "c", from: 3, to: 3 },
		{ team: "d", from: 4, to: 4 },
		{ team: "x", from: 5, to: 6 },
		{ team: "z", from: 5, to: 6 },
		{ team: "y", from: 7, to: 7 },
	]);
});

it("ranks the summer finalists above winners of independent earlier splits (P2, P3)", () => {
	const { competitions, teams } = realSeason(5);
	const result = buildStageGraph(competitions, teams);
	if (!result.ok) throw Error(result.error.code);
	const row = (stage: string, team: string, rank: number) => ({
		year: 2026,
		competition: "LCS",
		stage,
		team,
		rank,
		position: 0,
	});
	expect(
		finalPlacings(
			result.graph,
			[
				row("lock-in-playoffs", "b", 1),
				row("summer-playoffs", "b", 2),
				row("summer-playoffs", "a", 1),
			],
			2026,
			"LCS",
		),
	).toEqual([
		{ team: "a", from: 1, to: 1 },
		{ team: "b", from: 2, to: 2 },
	]);
});
it("counts a single winner by participation then role and splits players by role and team (P4, P5)", () => {
	const rows = fold(
		career,
		season(),
		game("one", 1),
		game("one", 1),
		series("groups"),
		game("one", 2),
		game("one", 5),
		series(),
	);
	expect(rows.rosters.filter((r) => r.player === "one")).toMatchObject([
		{
			year: 2026,
			competition: "cup",
			team: "a",
			player: "one",
			role: "jungle",
			games: 2,
			wins: 2,
			best: 2,
		},
		{
			year: 2026,
			competition: "cup",
			team: "a",
			player: "one",
			role: "mid",
			games: 1,
			wins: 1,
			best: 0,
		},
		{
			year: 2026,
			competition: "cup",
			team: "b",
			player: "one",
			role: "top",
			games: 1,
			wins: 0,
			best: 0,
		},
	]);
	expect(rows.rosters.reduce((n, r) => n + r.best, 0)).toBe(4);
});
it("replays moves strictly before the final and credits departed players, never unused subs (P6, P7, P11)", () => {
	const transfer = (player: string, from: string, to: string) => ({
		type: "market.transferred",
		player,
		from,
		to,
		day: 7,
	});
	const rows = fold(
		career,
		season(),
		{
			type: "staff.promoted",
			person: "first",
			team: "a",
			from: { role: "assistantCoach" },
		},
		game(),
		series("groups"),
		transfer("one", "a", "b"),
		transfer("sub", "b", "a"),
		{ type: "contract.expired", player: "free", team: "a" },
		{ type: "players.retired", season: 2026, players: [{ player: "old" }] },
		game("new"),
		series(),
		{
			type: "staff.assigned",
			person: "coach",
			post: { role: "headCoach" },
			team: "a",
		},
		finish(),
		transfer("late", "b", "a"),
	);
	expect(
		rows.moves.map((r) => [r.position, r.day, r.person, r.kind, r.from, r.to]),
	).toEqual([
		[2, 0, "first", "staff", "a", "a"],
		[5, 7, "one", "player", "a", "b"],
		[6, 7, "sub", "player", "b", "a"],
		[7, 7, "free", "player", "a", null],
		[8, 7, "old", "player", null, null],
		[11, 7, "coach", "staff", "a", "a"],
		[13, 7, "late", "player", "b", "a"],
	]);
	const honour = rows.honours[0];
	if (!honour) throw Error("missing title");
	expect(
		championRoster(
			honour,
			{
				players: ["one", "free", "old", "new", "p1", "p2", "p3", "p4"],
				coach: null,
			},
			rows,
		),
	).toEqual({
		coach: "coach",
		winners: ["one", "p1", "p2", "p3", "p4", "new"].sort(),
		substitutes: ["sub"],
	});
});
it("excludes quick draft, tournament and exhibition without a career (P9)", () => {
	for (const facts of [[game()], [season(), game(), series(), finish()]])
		expect(fold(...facts)).toEqual(fold());
});

/** The rows of `facts` folded one by one, each from the context before it. */
function foldEach(...facts: Emitted[]) {
	let context: ReturnType<typeof projectFacts>["context"] = null;
	const batches = facts.map((f, position) => {
		const batch = projectFacts(context, [{ ...f, position }]);
		context = batch.context;
		return batch.rows;
	});
	return {
		moves: batches.flatMap((r) => r.moves),
		honours: batches.flatMap((r) => r.honours),
		rosters: batches.flatMap((r) => r.rosters),
	};
}
const staffOf = (headCoach?: string) => ({
	...(headCoach && { headCoach }),
	analysts: [],
	positionalCoaches: {},
});
const assign = (team: string, before?: string, after?: string) => ({
	type: "staff.assigned",
	team,
	post: { role: "headCoach" },
	person: after ?? null,
	before: staffOf(before),
	after: staffOf(after),
});
const accept = (from: string, to: string) => ({
	type: "career.offerAccepted",
	offerId: "o1",
	from,
	to,
});
const sacked = { type: "career.sacked", season: 2026, reason: "trust" };

/** The head coach of the title `a` wins after `facts`, in one fold and in many. */
function coachOfTitle(initial: string | null, ...facts: Emitted[]) {
	const all = [career, ...facts, game(), series(), finish()];
	const rows = fold(...all);
	expect(foldEach(...all).moves).toEqual(rows.moves);
	const honour = rows.honours.at(-1);
	if (!honour) throw Error("missing title");
	return championRoster(honour, { players: [], coach: initial }, rows).coach;
}

it("gives the old club its AI's head coach back once the user leaves (P7)", () => {
	const emptied = assign("a", "ana");
	expect(coachOfTitle("ana", season(), emptied)).toBeNull();
	expect(coachOfTitle("ana", season(), emptied, accept("a", "b"))).toBe("ana");
	expect(coachOfTitle("ana", season(), emptied, sacked, accept("a", "b"))).toBe(
		"ana",
	);
	expect(
		coachOfTitle("ana", season(), emptied, season(), accept("a", "b")),
	).toBe("ana");
	// The coach its AI promoted at the career's start, not the content's.
	const promoted = {
		type: "staff.promoted",
		team: "a",
		person: "bo",
		from: { role: "assistantCoach" },
	};
	expect(
		coachOfTitle(
			null,
			season(),
			promoted,
			assign("a", "bo", "cy"),
			assign("a", "cy"),
			accept("a", "b"),
		),
	).toBe("bo");
	// Back at the club, the user's own choice counts again.
	expect(
		coachOfTitle(
			"ana",
			season(),
			emptied,
			accept("a", "b"),
			accept("b", "a"),
			assign("a", "ana", "cy"),
		),
	).toBe("cy");
});

it("a sacked user's club keeps the coaches its AI gives it (#1941)", () => {
	const promotes = assign("a", undefined, "bo");
	const own = [season(), assign("a", undefined, "cy"), sacked];
	for (const later of [[], [accept("a", "b")], [season(), accept("a", "b")]])
		expect(coachOfTitle(null, ...own, promotes, ...later)).toBe("bo");
	expect(
		coachOfTitle(
			null,
			...own,
			promotes,
			assign("a", "bo", "di"),
			accept("a", "b"),
		),
	).toBe("di");
});

it("an AI club's assignment leaves the coach of the user's club alone (#1938)", () => {
	const change = assign("a", "ana", "cy");
	const rival = assign("b", "flo", "gus");
	expect(coachOfTitle("ana", season(), change, rival, accept("a", "b"))).toBe(
		"ana",
	);
	const { moves } = fold(career, season(), rival, accept("a", "b"));
	expect(moves).toHaveLength(1);
});

it("a head coach who leaves the club wins nothing with it (#1938)", () => {
	const signed = {
		type: "staff.signed",
		person: "ana",
		from: "a",
		to: "b",
		post: { role: "headCoach" },
	};
	const released = { type: "contract.released", staff: "ana", team: "a" };
	const expired = { type: "contract.expired", staff: "ana", team: "a" };
	for (const leaves of [signed, released, expired]) {
		expect(coachOfTitle("ana", season(), leaves)).toBeNull();
		expect(coachOfTitle("bo", season(), leaves)).toBe("bo");
		// Nor does the old club get back a coach who is gone.
		expect(
			coachOfTitle(
				"ana",
				season(),
				assign("a", "ana", "cy"),
				leaves,
				accept("a", "b"),
			),
		).toBeNull();
	}
	expect(
		fold(career, season(), signed, released).moves.map((m) => [
			m.kind,
			m.person,
			m.from,
			m.to,
			m.post,
		]),
	).toEqual([
		["staff", "ana", "a", "b", { role: "headCoach" }],
		["staff", "ana", "a", null, null],
	]);
});

it("adds no staff move on leaving a club whose head coach is its AI's (P7)", () => {
	const swap = { ...assign("a", "ana", "ana"), post: { role: "psychologist" } };
	for (const facts of [
		[],
		[swap],
		[assign("a", "ana"), assign("a", undefined, "ana")],
	])
		expect(
			fold(career, season(), ...facts, accept("a", "b")).moves,
		).toHaveLength(facts.length);
});

it("dates a change made while the user's series waits on the day it waits (P6)", () => {
	const pending = {
		type: "competition.seriesPending",
		competition: "cup",
		stage: "final",
		day: 7,
		teams: ["a", "b"],
	};
	const facts = [
		career,
		season(),
		pending,
		assign("a", "ana", "cy"),
		game(),
		series(),
		assign("a", "cy", "ana"),
		season(),
		assign("a", "ana", "cy"),
	];
	const { moves } = fold(...facts);
	expect(moves.map(({ day }) => day)).toEqual([7, 7, 0]);
	expect(foldEach(...facts).moves).toEqual(moves);
});
