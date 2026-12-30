import type { BracketView, QueryViews } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

afterEach(cleanup);
const careers = careersCore();
type Match = BracketView["matches"][number];
const first: Match = {
	id: "a",
	side: "upper",
	round: 1,
	bestOf: 3,
	teamA: "shoal",
	teamB: "forge",
	priority: null,
	status: "ready",
	winner: null,
	loser: null,
	from: [
		{ kind: "seed", rank: 1 },
		{ kind: "seed", rank: 4 },
	],
};
const final: Match = {
	...first,
	id: "b",
	round: 2,
	status: "waiting",
	teamA: null,
	teamB: null,
	from: [
		{ kind: "winner", match: "a" },
		{ kind: "winner", match: "c" },
	],
};
const loss: Match = {
	...first,
	status: "done",
	winner: "shoal",
	loser: "forge",
	series: "played",
	score: [2, 1],
};

type Overview = QueryViews["season.overview"];
type StageName = NonNullable<
	Overview["competitions"][number]["stages"][number]["name"]
>["stage"];

/** Forge's career on Inicio: its series, its bracket and the season changed. */
async function open({
	matches,
	next,
	recent = [],
	season = (overview) => overview,
	locale,
}: {
	matches: Match[];
	/** The stage of its next series, if it has one. */
	next?: string;
	/** The stages of its latest ones, the newest first. */
	recent?: string[];
	season?: (overview: Overview) => Overview;
	locale?: string;
}) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "career.overview", (home) => {
		if (!home?.next) throw new Error("missing fixture");
		const { next: series } = home;
		return {
			...home,
			next: next ? { ...series, stage: next } : null,
			recent: recent.map((stage) => ({
				...series,
				stage,
				opponent: "shoal",
				won: false,
				score: [1, 2] as [number, number],
			})),
		};
	});
	withView(apis, "competition.bracket", () => ({
		matches,
		champion: null,
		losses: {},
	}));
	withView(apis, "season.overview", season);
	return openCareer({ ...careers, apis: () => apis }, locale);
}

const card = (name = "Playoffs") =>
	within(screen.getByRole("region", { name }));

test("single elimination replaces the table and opens the bracket by keyboard", async () => {
	const { user, router } = await open({
		matches: [first, final],
		next: "playoffs",
		recent: ["regular"],
	});
	expect(screen.queryByRole("region", { name: "Clasificación" })).toBeNull();
	const next = card().getByRole("button", {
		name: /Semifinal: Forge contra Shoal/i,
	});
	expect(next.textContent).toMatch(/Si ganasFinalSi pierdesEliminado$/);
	next.focus();
	await user.keyboard("{Enter}");
	expect(router.state.location.pathname).toBe(
		"/carrera/competicion/rift-league",
	);
	expect(router.state.location.search).toMatchObject({
		stage: "playoffs",
		view: "bracket",
	});
});

const lower: Match = {
	...final,
	id: "l",
	side: "lower",
	from: [
		{ kind: "loser", match: "a" },
		{ kind: "loser", match: "c" },
	],
};
const grand: Match = {
	...final,
	id: "g",
	side: "final",
	round: 1,
	from: [
		{ kind: "winner", match: "a" },
		{ kind: "winner", match: "l" },
	],
};

test("double elimination shows the drop, the rival to be decided and the played score", async () => {
	await open({ matches: [first, lower, grand], next: "playoffs" });
	expect(card().getByRole("button", { name: /Shoal/ }).textContent).toMatch(
		/Si ganasGran finalSi pierdesFinal inferior$/,
	);
	cleanup();
	const { user, router } = await open({
		matches: [loss, { ...lower, teamA: "forge" }, grand],
		next: "playoffs",
	});
	expect(
		card().getByRole("button", {
			name: /Final inferior: Forge contra Por decidir, Perdedor de/,
		}),
	).toBeTruthy();
	// The team's own score goes first, wherever the bracket has it.
	await user.click(card().getByRole("button", { name: /Forge 1 a 2 Shoal/ }));
	expect(router.state.location.pathname).toBe("/carrera/serie/played");
});

test("the last series says whether the team is champion, runner-up or out", async () => {
	const decided = { ...loss, id: "b", round: 2 };
	for (const [matches, word] of [
		[[loss, final], "Eliminado"],
		[[{ ...first, status: "done", winner: "forge" }, decided], "Subcampeón"],
		[
			[first, { ...decided, winner: "forge", loser: "shoal", score: [1, 2] }],
			"Campeón",
		],
	] as [Match[], string][]) {
		await open({ matches, recent: ["playoffs", "regular"] });
		expect(card().getByText(word), word).toBeTruthy();
		cleanup();
	}
});

test("the winner of a split is champion, though the league goes on", async () => {
	const won = { ...loss, winner: "forge", loser: "shoal" };
	await open({
		matches: [won],
		recent: ["playoffs"],
		season: (overview) => ({
			...overview,
			competitions: overview.competitions.map((competition) => ({
				...competition,
				stages: [
					...competition.stages,
					{
						...competition.stages[0],
						stage: "summer",
						name: { split: "summer", stage: "regularSeason" },
					},
				] as typeof competition.stages,
			})),
		}),
	});
	expect(card().getByText("Campeón")).toBeTruthy();
});

test("a series that leads to another stage names it, also for its loser", async () => {
	const exits = { winner: "finals", loser: "regular" };
	// The core knows «playoffs»: here it is the play-in, before two stages.
	const season = (overview: Overview): Overview => ({
		...overview,
		competitions: overview.competitions.map((competition) => {
			const named = (at: number, stage: string, name: StageName) => ({
				...(competition.stages[at] as (typeof competition.stages)[0]),
				stage,
				name: { split: "winter" as const, stage: name },
			});
			return {
				...competition,
				stages: [
					named(1, "playoffs", "playIn"),
					named(0, "regular", "lastChance"),
					named(1, "finals", "playoffs"),
				],
			};
		}),
	});
	await open({ matches: [{ ...first, exits }], next: "playoffs", season });
	expect(
		card("Play-in").getByRole("button", { name: /Shoal/ }).textContent,
	).toMatch(/Si ganasPlayoffsSi pierdesÚltima oportunidad$/);
	cleanup();
	await open({ matches: [{ ...loss, exits }], recent: ["playoffs"], season });
	expect(card("Play-in").getByText("Última oportunidad")).toBeTruthy();
});

/** A league whose split goes on after `playoffs`, as the LCP seeding series. */
const seeding = (overview: Overview): Overview => ({
	...overview,
	competitions: overview.competitions.map((competition) => ({
		...competition,
		stages: [
			...competition.stages.map((stage) => ({
				...stage,
				name:
					stage.stage === "playoffs"
						? ({ split: "summer", stage: "lowerSeeding" } as const)
						: ({ split: "summer", stage: "swiss" } as const),
			})),
			{
				...(competition.stages[1] as (typeof competition.stages)[0]),
				stage: "finals",
				name: { split: "summer", stage: "playoffs" },
			},
		],
	})),
});

test("winning a series that only orders the teams that are out does not qualify", async () => {
	// LCP `split-3-seed-low`: fifth against sixth, and the split goes on.
	await open({ matches: [first], next: "playoffs", season: seeding });
	const next = screen
		.getAllByRole("button", { name: /Forge contra Shoal/ })
		.at(-1);
	expect(next?.textContent).toMatch(/Si ganasEliminadoSi pierdesEliminado$/);
	cleanup();
	const won = { ...loss, winner: "forge", loser: "shoal" };
	await open({ matches: [won], recent: ["playoffs"], season: seeding });
	expect(screen.queryByText("Clasificado")).toBeNull();
	expect(screen.getByText("Eliminado")).toBeTruthy();
});

test("winning a bracket that closes its split below qualifies", async () => {
	const won = { ...loss, side: "lower" as const, winner: "forge" };
	await open({ matches: [won], recent: ["playoffs"] });
	expect(card().getByText("Clasificado")).toBeTruthy();
});

test("the last playoffs stay until the team plays in its next table", async () => {
	// Others have played in it already.
	const season = (overview: Overview): Overview => ({
		...overview,
		competitions: overview.competitions.map((competition) => ({
			...competition,
			stages: competition.stages.map((stage) =>
				stage.stage === "regular" ? { ...stage, status: "live" } : stage,
			),
		})),
	});
	const series = { matches: [loss], next: "regular", season };
	await open({ ...series, recent: ["playoffs", "regular"] });
	expect(card().getByText("Subcampeón")).toBeTruthy();
	cleanup();
	const { core } = await open({ ...series, recent: ["regular", "playoffs"] });
	expect(screen.getByRole("region", { name: "Clasificación" })).toBeTruthy();
	expect(
		core.query.mock.calls.some(([q]) => q.kind === "competition.bracket"),
	).toBe(false);
});

test("between splits the match says no place until the new table has one", async () => {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "career.overview", (home) => {
		if (!home?.next) throw new Error("missing fixture");
		const series = { ...home.next, opponent: "shoal", won: false };
		const played = (stage: string) => ({
			...series,
			stage,
			score: [1, 2] as [number, number],
		});
		return { ...home, recent: [played("playoffs"), played("winter")] };
	});
	withView(apis, "season.overview", (overview) => ({
		...overview,
		competitions: overview.competitions.map((competition) => ({
			...competition,
			stages: [
				{
					...(competition.stages[0] as (typeof competition.stages)[0]),
					stage: "winter",
				},
				...competition.stages,
			],
		})),
	}));
	withView(apis, "competition.bracket", () => ({
		matches: [loss],
		champion: null,
		losses: {},
	}));
	// The winter table is over; the next one has not started.
	const asked: string[] = [];
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		if (request.kind !== "competition.standings") return query(request);
		const { stage } = request.params;
		asked.push(stage);
		const regular = { ...request.params, stage: "regular" };
		const result = await query({ ...request, params: regular } as never);
		const table = result as { view: QueryViews["competition.standings"] };
		return {
			...table,
			view: table.view && {
				...table.view,
				rows: table.view.rows.map((row) => ({
					...row,
					seriesWins: stage === "winter" ? 1 : 0,
				})),
			},
		} as never;
	});
	await openCareer({ ...careers, apis: () => apis });
	expect(card().getByText("Subcampeón")).toBeTruthy();
	expect(asked).toContain("regular");
	expect(
		screen.getByRole("region", { name: "Próxima serie" }).textContent,
	).not.toContain("en la liga");
});

test("no bracket without a club", async () => {
	const [id] = careers.create({ name: "Forge" });
	if (!id) throw new Error("missing career");
	careers.edit(id, (state) => {
		state.sacking = true;
		state.sacked = { season: 2026, reason: "repeated" };
	});
	const { core } = await openCareer(careers);
	expect(screen.getByRole("region", { name: "Sin equipo" })).toBeTruthy();
	expect(
		core.query.mock.calls.some(([q]) => q.kind === "competition.bracket"),
	).toBe(false);
});
