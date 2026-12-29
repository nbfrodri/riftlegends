import {
	type MatchContent,
	type MatchPreview,
	ROLES,
	type TeamStrategy,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalMatchContent } from "../match/fixtures/content";
import { abs } from "../math";
import { viewPreview } from "./match-preview";
import { drafted, loaded, ok, run } from "./match-test-fixture";
import type { SeriesState } from "./series";

// #1783: the preview tells what the game then counts with, for the user's
// team, Forge, against the coach of Shoal.

const PLAN: TeamStrategy = {
	tempo: "fast",
	objectives: "balanced",
	risk: "balanced",
};
const NO_PLAN: TeamStrategy = { ...PLAN, tempo: "balanced" };

const teamsWith = (
	change: (
		team: MatchContent["teams"][number],
	) => Partial<MatchContent["teams"][number]>,
): MatchContent => ({
	...fictionalMatchContent,
	teams: fictionalMatchContent.teams.map((team) => ({
		...team,
		...change(team),
	})),
});
const rivalPlays = (tempo: TeamStrategy["tempo"]) =>
	teamsWith(({ id, strategy }) => ({
		strategy: id === "shoal" ? { ...strategy, tempo } : strategy,
	}));
const draftedWith = (match: MatchContent, extra: object = {}) =>
	drafted(loaded(match), [null, "coach"], { format: "bo5", ...extra });

function preview(state: SeriesState, strategy?: TeamStrategy) {
	const view = viewPreview(state, { strategy });
	if (!view) throw new Error("no preview");
	return view;
}

interface Started {
	profiles: Record<
		"blue" | "red",
		Record<"phases" | "contests", Record<string, number>>
	>;
}

const started = (state: SeriesState, strategy: TeamStrategy) =>
	ok(run(state, "match.play", { strategy })).facts.find(
		({ type }) => type === "match.started",
	) as unknown as Started;

const totals = (
	{ profile }: MatchPreview,
	side: "own" | "rival",
	group: "phases" | "contests",
) =>
	Object.fromEntries(
		(profile?.[group] ?? []).map((row) => [row.part, row[side].total]),
	);

describe("the profile of both teams", () => {
	it("is the one the match starts with, of the same seed and the user's plan", () => {
		const state = draftedWith(rivalPlays("balanced"));
		const mine = state.draft?.blue === "forge" ? "blue" : "red";
		const theirs = mine === "blue" ? "red" : "blue";
		for (const plan of [PLAN, NO_PLAN]) {
			const view = preview(state, plan);
			const { profiles } = started(state, plan);
			for (const group of ["phases", "contests"] as const) {
				expect(totals(view, "own", group)).toEqual(profiles[mine][group]);
				expect(totals(view, "rival", group)).toEqual(profiles[theirs][group]);
			}
		}
	});

	it("follows the plan on screen and never lets the rival's show (#1666)", () => {
		const fast = preview(draftedWith(rivalPlays("fast")), PLAN);
		expect(fast.profile).toEqual(
			preview(draftedWith(rivalPlays("slow")), PLAN).profile,
		);
		const other = preview(draftedWith(rivalPlays("fast")), NO_PLAN);
		const early = ({ profile }: MatchPreview) => profile?.phases[0];
		expect(early(fast)?.own.total).toBeGreaterThan(
			early(other)?.own.total ?? Number.NaN,
		);
		expect(early(fast)?.rival).toEqual(early(other)?.rival);
	});

	it("gives at most three causes that count, strongest first", () => {
		const { profile } = preview(draftedWith(fictionalMatchContent), PLAN);
		const rows = [...(profile?.phases ?? []), ...(profile?.contests ?? [])];
		expect(rows).toHaveLength(8);
		for (const { own, rival } of rows)
			for (const { causes } of [own, rival]) {
				const sizes = causes.map(({ points }) => abs(points));
				expect(sizes.length).toBeLessThanOrEqual(3);
				expect(sizes).not.toContain(0);
				expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
			}
	});

	it("waits for the draft and for the user's plan", () => {
		const state = draftedWith(fictionalMatchContent);
		expect(preview(state).profile).toBeNull();
		expect(preview({ ...state, phase: "side" }, PLAN).profile).toBeNull();
	});
});

describe("who has the most and the least of what counts", () => {
	const experienced = (values: readonly number[]): MatchContent => ({
		...fictionalMatchContent,
		players: fictionalMatchContent.players.map((player) => {
			const role = ROLES.findIndex((role) => player.id.endsWith(`-${role}`));
			return {
				...player,
				attributes: { ...player.attributes, experience: values[role] ?? 0 },
			};
		}),
	});
	const inFinal = (values: readonly number[]) =>
		preview(draftedWith(experienced(values), { stage: "final" })).teams;

	it("is told only when the stage or two losses make it count", () => {
		const base = draftedWith(fictionalMatchContent);
		const lost = (winners: readonly string[]) =>
			preview({
				...base,
				game: winners.length + 1,
				outcomes: winners.map((winner) => ({ winner, edge: "siege" })),
			});
		const none = { experience: null, resilience: null };
		expect(preview(base).teams).toMatchObject([none, none]);
		expect(lost(["shoal", "forge"]).teams).toMatchObject([none, none]);
		const [mine, rival] = lost(["shoal", "shoal"]).teams;
		expect(mine.resilience?.best.value).toBeGreaterThan(0);
		expect(rival).toMatchObject(none);
	});

	it("gives a tie to the first role, in the usual order", () => {
		for (const team of inFinal([40, 90, 90, 40, 60]))
			expect(team.experience).toMatchObject({
				best: { role: "jungle", value: 90 },
				worst: { role: "top", value: 40 },
			});
	});

	it("names one player when all five have the same", () => {
		for (const team of inFinal([70, 70, 70, 70, 70]))
			expect(team.experience).toMatchObject({
				best: { role: "top", value: 70 },
				worst: null,
			});
	});
});

describe("the coach who adapts", () => {
	const match = teamsWith(({ id }) => ({
		adaptation: id === "shoal" ? 80 : 30,
	}));
	const after = (winner: string) => {
		const state = draftedWith(match);
		return preview({
			...state,
			game: 2,
			outcomes: [{ winner, edge: "siege" }],
		}).adaptation;
	};

	it("is the one who lost the last game, with the contest he fixes", () => {
		expect(preview(draftedWith(match)).adaptation).toBeNull();
		expect(after("forge")).toEqual({
			team: "shoal",
			rating: 80,
			contest: "siege",
		});
		expect(after("shoal")).toEqual({
			team: "forge",
			rating: 30,
			contest: "siege",
		});
	});
});

it("tells the coach of the rival and the edge of the blue side the match reads", () => {
	const view = preview(draftedWith(fictionalMatchContent));
	const shoal = fictionalMatchContent.teams.find(({ id }) => id === "shoal");
	expect(view.coach).toEqual(shoal?.coach);
	expect(view.blueSide).toBe(fictionalMatchContent.rules.blueSide);
	expect(view.stage).toBe("regular");
});
