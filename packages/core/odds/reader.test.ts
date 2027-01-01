import type { OddsRequest } from "@rift-legends/contracts";
import { afterEach, describe, expect, test, vi } from "vitest";
import { staffPerson } from "../career/staff.fixtures";
import { draftStateWith } from "../draft";
import { drafted, loaded } from "../draft/match-test-fixture";
import * as core from "../index";
import * as estimates from "./estimate";

afterEach(() => {
	vi.restoreAllMocks();
});

function* samplesFrom(done = 0): Generator<estimates.Odds, void> {
	for (let n = done + 1; n <= 120; n++)
		yield { samples: n, games: n, series: [n, 0], game: [0, n] };
}
const samples = () => samplesFrom();
const setup: Extract<OddsRequest, { screen: "quick" }> = {
	screen: "quick",
	content: "fictional",
	teams: ["forge", "shoal"],
	format: "bo5",
	fearless: "off",
};
const state = loaded();
const match = {
	...core.packagedMatchContent,
	staff: [
		staffPerson("ana", "forge", { role: "headCoach" }),
		staffPerson("cy", "forge", { role: "analyst" }),
	],
};
const draft = draftStateWith(core.packagedDraftContent, match);
const strategy = { tempo: "fast", risk: "safe", objectives: "baron" } as const;

/** A reader that must find a chance to give. */
function reader() {
	const read = core.createOddsReader();
	return (...asked: Parameters<typeof read>) => {
		const reading = read(...asked);
		if (!reading) throw new Error("no series");
		return reading;
	};
}

/** The same teams and content once the draft is done. */
const played = {
	...drafted(state, [null, "coach"], { format: "bo5" }),
	content: draft.content,
	match: draft.match,
};

test("U1: a Bo5 only discloses 30/60/90/120, a Bo3 only the end", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
	for (const format of ["bo5", "bo3"] as const) {
		const read = reader();
		const result = read(draft, { ...setup, format });
		const steps = [...(result.steps ?? [])];
		expect(steps.flatMap((step, i) => (step ? [i + 1] : []))).toEqual(
			format === "bo5" ? [30, 60, 90, 120] : [120],
		);
		const widths = steps.flatMap((step) =>
			step && "chance" in step && step.chance?.kind === "range"
				? [step.chance.high - step.chance.low]
				: [],
		);
		expect(widths).toEqual(format === "bo5" ? [45, 35, 35, 25] : [25]);
		expect(steps.at(-1)).toEqual({
			chance: {
				kind: "range",
				analyst: "cy",
				provisional: false,
				low: 75,
				high: 100,
			},
			name: "cy",
		});
	}
});

test("U2: game one reuses the game's wins and the same analyst, and only resamples after a plan change", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
	const games = vi.spyOn(estimates, "gameOdds").mockImplementation(samples);
	const read = reader();
	const preview = read(draft, setup);
	expect([...(preview.steps ?? [])]).toHaveLength(120);
	const plan = { screen: "plan", strategy } as const;
	const view = [...(read(played, plan).steps ?? [])].at(-1);
	expect(view).toMatchObject({
		before: { analyst: "cy", low: 0, high: 25 },
		after: { analyst: "cy" },
	});
	expect(read(played, plan).view).toEqual(view);
	expect(games).toHaveBeenCalledTimes(1);
	expect(games).toHaveBeenCalledWith(
		played,
		expect.any(String),
		"afterDraft",
		strategy,
	);
	const changed = read(played, {
		...plan,
		strategy: { ...strategy, tempo: "slow" },
	});
	expect([...(changed.steps ?? [])]).toHaveLength(120);
	expect(games).toHaveBeenCalledTimes(2);
});

test("U2: cancelling one sample short leaves just one pre-draft game to simulate", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
	const games = vi.spyOn(estimates, "gameOdds");
	const read = reader();
	const preview = read(draft, setup);
	for (let n = 0; n < 119; n++) preview.steps?.next();
	preview.steps?.return();
	const plan = read(played, { screen: "plan", strategy });
	plan.steps?.next();
	plan.steps?.next();
	expect(games.mock.calls.at(-1)?.[2]).toBe("afterDraft");
});

test("U1: reopening an interrupted preview goes on from its last sample and range", () => {
	const series = vi.spyOn(estimates, "seriesOdds");
	series.mockImplementation((_state, _series, from) =>
		samplesFrom(from?.samples),
	);
	const read = reader();
	const first = read(draft, setup);
	let shown: unknown;
	for (let n = 0; n < 70; n++) shown = first.steps?.next().value ?? shown;
	first.steps?.return();
	const again = read(draft, setup);
	expect(again.view).toEqual(shown);
	expect([...(again.steps ?? [])]).toHaveLength(50);
	expect(read(draft, setup).steps).toBeUndefined();
});

test("P4: a team without an analyst gets the provisional word of a Bo5 too", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(() => samplesFrom());
	const vacant = draftStateWith(core.packagedDraftContent, {
		...match,
		staff: [],
	});
	const { steps } = reader()(vacant, setup);
	const views = [...(steps ?? [])].filter(Boolean);
	expect(views).toHaveLength(4);
	expect(views[0]).toEqual({
		chance: { kind: "word", word: "favorite", provisional: true },
		name: null,
	});
});

test("U1: other lineups drop the estimate but not who gives it", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(() => samplesFrom());
	const read = reader();
	const analyst = [...(read(draft, setup).steps ?? [])].at(-1);
	const vacant = draftStateWith(core.packagedDraftContent, {
		...match,
		staff: [],
	});
	const changed = read(vacant, setup);
	expect(changed.view).toEqual({ chance: null, name: "cy" });
	expect([...(changed.steps ?? [])].at(-1)).toEqual(analyst);
});

test("U2: the chance before the draft comes first, and a plan change keeps it", () => {
	vi.spyOn(estimates, "gameOdds").mockImplementation(() => samplesFrom());
	const read = reader();
	const plan = { screen: "plan", strategy } as const;
	const { steps } = read(played, plan);
	const views = [];
	for (let n = 0; n < 121; n++) views.push(steps?.next().value);
	const before = views[119];
	expect(before).toMatchObject({ before: { kind: "range" }, after: null });
	expect(views.slice(0, 119).every((view) => view === null)).toBe(true);
	const changed = read(played, {
		...plan,
		strategy: { ...strategy, tempo: "slow" },
	});
	expect(changed.view).toEqual(before);
	expect([...(changed.steps ?? [])]).toHaveLength(120);
});

test("U2: another series of the same teams estimates its own score", () => {
	const games = vi.spyOn(estimates, "gameOdds");
	games.mockImplementation(() => samplesFrom());
	const read = reader();
	const plan = { screen: "plan", strategy } as const;
	const second = (winner: string) => ({
		...played,
		game: 2,
		outcomes: [{ winner, edge: null }],
	});
	expect([...(read(second("forge"), plan).steps ?? [])]).toHaveLength(240);
	expect(read(second("forge"), plan).steps).toBeUndefined();
	expect([...(read(second("shoal"), plan).steps ?? [])]).toHaveLength(240);
	expect(games.mock.calls.map(([, , moment]) => moment)).toEqual([
		"beforeDraft",
		"afterDraft",
		"beforeDraft",
		"afterDraft",
	]);
});

describe("what the draft gave, by the exact chances (#2258)", () => {
	const plan = { screen: "plan", strategy } as const;
	/** An estimate the first team ends with `won` games of the 120. */
	const winning = (won: number) =>
		(function* () {
			for (let n = 1; n <= 120; n++)
				yield {
					samples: n,
					games: n,
					series: [0, 0],
					game: [n < won ? n : won, 0],
				} as const;
		})();
	const compare = (before: number, after: number, members = match.staff) => {
		vi.spyOn(estimates, "gameOdds").mockImplementation(
			(_state, _id, moment: string) =>
				winning(moment === "beforeDraft" ? before : after),
		);
		const read = reader();
		const game = { ...played, match: { ...match, staff: members } };
		return [...(read(game, plan).steps ?? [])].filter(Boolean);
	};

	test.each([
		[60, 74, "up"],
		[60, 73, "same"],
		[60, 46, "down"],
	] as const)("%i to %i games of 120: %s", (before, after, moved) => {
		const [first, last] = compare(before, after);
		expect(first).not.toHaveProperty("moved");
		expect(last).toMatchObject({ moved });
	});

	test("a team without an analyst is told the same, whatever its words", () => {
		// 61 % is the favorite and 59 % even, but two points are noise.
		expect(compare(73, 71, []).at(-1)).toMatchObject({
			before: { word: "favorite" },
			after: { word: "even" },
			moved: "same",
		});
		expect(compare(74, 90, []).at(-1)).toMatchObject({
			before: { word: "favorite" },
			after: { word: "favorite" },
			moved: "up",
		});
	});
});

describe("after the game (#2258)", () => {
	const plan = { screen: "plan", strategy } as const;
	const result = { screen: "result", game: 1 } as const;
	/** The series once its first game is over, and the picks are kept. */
	const after = (winner: string) => {
		const { draft: made } = played;
		if (!made) throw new Error("no draft");
		return {
			...played,
			phase: "side" as const,
			game: 2,
			outcomes: [{ winner, edge: null }],
			previous: [{ [made.blue]: made.picks.blue, [made.red]: made.picks.red }],
		};
	};

	test("the chances around its draft are those of the plan, whoever won", () => {
		const games = vi.spyOn(estimates, "gameOdds");
		games.mockImplementation(() => samplesFrom());
		const read = reader();
		const shown = [...(read(played, plan).steps ?? [])].at(-1);
		for (const winner of ["forge", "shoal"])
			expect(read(after(winner), result)).toEqual({ view: shown });
		expect(games).toHaveBeenCalledTimes(2);
	});

	test("an estimate the game cut short goes on with the plan it was played with", () => {
		const games = vi.spyOn(estimates, "gameOdds");
		games.mockImplementation(() => samplesFrom());
		vi.spyOn(estimates, "resumeGameOdds").mockImplementation(
			(_state, _series, from) => samplesFrom(from.samples),
		);
		const read = reader();
		read(played, plan).steps?.next();
		const left = read(after("forge"), result);
		expect(left.view).toBeNull();
		expect([...(left.steps ?? [])].at(-1)).toMatchObject({
			before: { kind: "range" },
			after: { kind: "range" },
		});
		expect(games.mock.calls.at(-1)?.slice(2)).toEqual(["afterDraft", strategy]);
	});

	test("the plan it was played with is the last one asked", () => {
		const other = { ...strategy, tempo: "slow" } as const;
		vi.spyOn(estimates, "gameOdds").mockImplementation(
			function* (_state, _series, _when, asked) {
				for (const odds of samplesFrom())
					yield asked === other ? { ...odds, game: [odds.games, 0] } : odds;
			},
		);
		const read = reader();
		const views = [other, strategy].map((asked) =>
			[...(read(played, { ...plan, strategy: asked }).steps ?? [])].at(-1),
		);
		expect(views[0]).not.toEqual(views[1]);
		expect(read(after("forge"), result)).toEqual({ view: views[1] });
	});

	test("nothing to read of a game whose series came to it another way", () => {
		vi.spyOn(estimates, "gameOdds").mockImplementation(() => samplesFrom());
		const { draft: made } = played;
		if (!made) throw new Error("no draft");
		const second = { ...after("forge"), phase: played.phase, draft: made };
		const read = core.createOddsReader();
		expect(read(second, plan)).toBeDefined();
		/** The series once its second game, with the same picks, is over too. */
		const over = (first: string) => ({
			...after(first),
			game: 3,
			outcomes: [first, "forge"].map((winner) => ({ winner, edge: null })),
			previous: [...second.previous, ...second.previous],
		});
		expect(read(over("forge"), { ...result, game: 2 })).toBeDefined();
		expect(read(over("shoal"), { ...result, game: 2 })).toBeUndefined();
	});

	test("nothing to read of a game without a plan, or of another draft", () => {
		const games = vi.spyOn(estimates, "gameOdds");
		games.mockImplementation(() => samplesFrom());
		const read = core.createOddsReader();
		expect(read(after("forge"), result)).toBeUndefined();
		read(played, plan);
		expect(read(after("forge"), { ...result, game: 2 })).toBeUndefined();
		const [picks] = after("forge").previous;
		const other = Object.fromEntries(
			Object.entries(picks ?? {}).map(([team, five]) => [
				team,
				[...five].reverse(),
			]),
		);
		expect(
			read({ ...after("forge"), previous: [other] }, result),
		).toBeUndefined();
	});
});
