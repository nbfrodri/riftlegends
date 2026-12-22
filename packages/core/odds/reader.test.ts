import { afterEach, expect, test, vi } from "vitest";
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
const setup = {
	screen: "quick",
	content: "fictional",
	teams: ["forge", "shoal"],
	format: "bo5",
	fearless: "off",
} as const;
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

test("U1: a Bo5 only discloses 30/60/90/120, a Bo3 only the end", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
	for (const format of ["bo5", "bo3"] as const) {
		const read = core.createOddsReader();
		const result = read(draft, { ...setup, teams: [...setup.teams], format });
		const steps = [...(result.steps ?? [])];
		expect(steps.flatMap((step, i) => (step ? [i + 1] : []))).toEqual(
			format === "bo5" ? [30, 60, 90, 120] : [120],
		);
		const widths = steps.flatMap((step) =>
			step && "chance" in step && step.chance.kind === "range"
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
	const read = core.createOddsReader();
	const preview = read(draft, { ...setup, teams: [...setup.teams] });
	expect([...(preview.steps ?? [])]).toHaveLength(120);
	const played = drafted(state, [null, "coach"], { format: "bo5" });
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
	const read = core.createOddsReader();
	const preview = read(draft, { ...setup, teams: [...setup.teams] });
	for (let n = 0; n < 119; n++) preview.steps?.next();
	preview.steps?.return();
	const played = drafted(state, [null, "coach"], { format: "bo5" });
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
	const read = core.createOddsReader();
	const params = { ...setup, teams: [...setup.teams] };
	const first = read(draft, params);
	let shown: unknown;
	for (let n = 0; n < 70; n++) shown = first.steps?.next().value ?? shown;
	first.steps?.return();
	const again = read(draft, params);
	expect(again.view).toEqual(shown);
	expect([...(again.steps ?? [])]).toHaveLength(50);
	expect(read(draft, params).steps).toBeUndefined();
});

test("P4: a team without an analyst gets the provisional word of a Bo5 too", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(() => samplesFrom());
	const vacant = draftStateWith(core.packagedDraftContent, {
		...match,
		staff: [],
	});
	const { steps } = core.createOddsReader()(vacant, {
		...setup,
		teams: [...setup.teams],
	});
	const views = [...(steps ?? [])].filter(Boolean);
	expect(views).toHaveLength(4);
	expect(views[0]).toEqual({
		chance: { kind: "word", word: "favorite", provisional: true },
		name: null,
	});
});

test("U1: other lineups drop the estimate but not who gives it", () => {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(() => samplesFrom());
	const read = core.createOddsReader();
	const params = { ...setup, teams: [...setup.teams] };
	const analyst = [...(read(draft, params).steps ?? [])].at(-1);
	const vacant = draftStateWith(core.packagedDraftContent, {
		...match,
		staff: [],
	});
	const changed = read(vacant, params);
	expect(changed.view).toBeNull();
	expect([...(changed.steps ?? [])].at(-1)).toEqual(analyst);
});

test("U2: the chance before the draft comes first, and a plan change keeps it", () => {
	vi.spyOn(estimates, "gameOdds").mockImplementation(() => samplesFrom());
	const read = core.createOddsReader();
	const played = drafted(state, [null, "coach"], { format: "bo5" });
	const plan = { screen: "plan", strategy } as const;
	const { steps } = read(played, plan);
	const views = [];
	for (let n = 0; n < 121; n++) views.push(steps?.next().value);
	const before = views[119];
	expect(before).toMatchObject({ before: { kind: "word" }, after: null });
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
	const read = core.createOddsReader();
	const plan = { screen: "plan", strategy } as const;
	const played = drafted(state, [null, "coach"], { format: "bo5" });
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
