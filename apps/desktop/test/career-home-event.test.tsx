import type { QueryViews } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// Plan 14, I2d (#2241): with the user's team out, Inicio shows the playoffs of
// its league or the international in play, and its champion once it is over.

afterEach(cleanup);
const careers = careersCore();

type Slot = QueryViews["competition.schedule"][number];
type Overview = QueryViews["season.overview"];
type Stage = Overview["competitions"][number]["stages"][number];
type Home = NonNullable<QueryViews["career.overview"]>;

const YEAR_DAY = { today: 45, next: 90 };

const stage = (
	id: string,
	play: Stage["play"],
	status: Stage["status"],
	name?: Stage["name"],
): Stage => ({
	stage: id,
	play,
	status,
	startDay: 40,
	endDay: 60,
	...(name && { name }),
});
const LEAGUE = "rift-league";

const slot = (day: number, teams: Slot["teams"], more: Partial<Slot> = {}) =>
	({
		id: `${more.stage ?? "playoffs"}-${day}-${teams.join("-")}`,
		competition: LEAGUE,
		stage: "playoffs",
		day,
		teams,
		bestOf: 5,
		status: teams.includes(null) ? "pending" : "ready",
		round: { kind: "semifinal", index: 1 },
		order: { index: 1, count: 1 },
		explanation: { rule: "first-available", earliestDay: day, skipped: [] },
		...more,
	}) as Slot;
const played = (
	day: number,
	teams: [string, string],
	more: Partial<Slot> = {},
) =>
	slot(day, teams, {
		status: "played",
		winner: teams[0],
		score: [3, 1],
		...more,
	});

const semi = played(44, ["shoal", "breakwater"]);
const other = slot(46, ["sunspoke", "nightjar"], {
	round: { kind: "semifinal", index: 2 },
});
const final = (more: Partial<Slot> = {}) =>
	slot(50, ["shoal", null], { round: { kind: "final" }, ...more });

/** The teams of the fictional league that play abroad in these tests. */
const ABROAD = ["longreach", "switchyard", "flintwake"];

const worldsTable = {
	destinations: [],
	pending: [],
	rows: [...ABROAD, "sunspoke", "nightjar", "breakwater", "shoal"].map(
		(team, index) => ({
			team,
			rank: index + 1,
			seriesWins: 1,
			seriesLosses: 1,
			gameWins: 1,
			gameLosses: 1,
			explanation: { criterion: "none", tied: [], values: {} },
		}),
	),
} as unknown as QueryViews["competition.standings"];

async function open({
	slots,
	league = "live",
	worlds,
	next = null,
	ahead = [],
	day = YEAR_DAY.today,
	recent = [],
	sacked = false,
	seeds,
	locale,
}: {
	slots: Slot[];
	league?: Stage["status"];
	/** The stages of Worlds, if it is on. */
	worlds?: Stage[];
	next?: Partial<NonNullable<Home["next"]>> | null;
	ahead?: QueryViews["competition.ahead"];
	day?: number;
	recent?: number[];
	sacked?: boolean;
	/** The place each team came to the bracket with. */
	seeds?: NonNullable<QueryViews["competition.bracket"]>["entrySeeds"];
	locale?: string;
}) {
	const [id] = careers.create({ name: "Forge" });
	if (sacked && id)
		careers.edit(id, (state) => {
			state.sacking = true;
			state.sacked = { season: 2026, reason: "repeated" };
		});
	const apis = careers.apis();
	withView(apis, "career.overview", (home) => {
		if (!home?.next) return home;
		const series = { ...home.next, day: YEAR_DAY.next };
		return {
			...home,
			day,
			next: next && { ...series, ...next },
			recent: recent.map((day) => ({
				...series,
				day,
				stage: "playoffs",
				opponent: "shoal",
				won: false,
				score: [1, 3] as [number, number],
			})),
		};
	});
	withView(apis, "season.overview", (season) => ({
		...season,
		competitions: [
			...season.competitions.map((competition) => ({
				...competition,
				stages: [
					stage("regular", "roundRobin", "finished"),
					stage("playoffs", "singleElim", league),
				],
			})),
			...(worlds
				? [
						{
							id: "worlds",
							status: "live" as const,
							stages: worlds,
							draws: [],
						},
					]
				: []),
		],
	}));
	withView(apis, "competition.schedule", (_, params) => {
		const { competition } = params as { competition?: string };
		return slots.filter(
			(entry) => !competition || entry.competition === competition,
		);
	});
	withView(apis, "competition.ahead", () => ahead);
	withView(apis, "competition.bracket", () => ({
		matches: [],
		champion: null,
		losses: {},
		...(seeds && { entrySeeds: seeds }),
	}));
	withView(apis, "content.database", (content) => ({
		...content,
		teams: content.teams.map((team) => ({
			...team,
			league: ABROAD.includes(team.id) ? "LCK" : LEAGUE,
		})),
	}));
	// The core of the fictional league knows no Worlds.
	const query = apis.core.query.getMockImplementation();
	apis.core.query.mockImplementation(async (request) =>
		request.kind === "competition.standings" &&
		request.params.competition === "worlds"
			? ({ ok: true, view: worldsTable } as never)
			: (query?.(request) as never),
	);
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	// The home takes the focus once it is whole.
	await waitFor(() =>
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { level: 1 }),
		),
	);
	return opened;
}

const region = (name: string | RegExp) =>
	within(screen.getByRole("region", { name }));
const HERO = "En juego, sin tu equipo";
const hero = () => region(HERO);

const own = { next: { opponent: "flintwake" } };

test("the league's playoffs go on without a team that was knocked out", async () => {
	const { router, user } = await open({
		slots: [semi, other, final()],
		recent: [44],
		...own,
	});
	expect(
		hero().getByText("Vuelves a jugar el 1 de abril contra Flintwake"),
	).toBeTruthy();
	for (const team of ["Sunspoke", "Nightjar"]) {
		expect(hero().getByRole("button", { name: team })).toBeTruthy();
		const lineup = within(
			hero().getByRole("list", { name: `Titulares de ${team}` }),
		);
		expect(await lineup.findAllByRole("listitem")).toHaveLength(5);
	}
	expect(hero().getByText("Mañana")).toBeTruthy();
	expect(screen.queryByRole("region", { name: "Próxima serie" })).toBeNull();

	const card = region("Playoffs");
	expect(screen.queryByRole("region", { name: "Clasificación" })).toBeNull();
	expect(
		card.getByRole("button", {
			name: "Final: Shoal contra Por decidir, 20 feb",
		}),
	).toBeTruthy();
	// The result opens its series.
	await user.click(
		card.getByRole("button", { name: "Semifinal 1: Shoal 3 a 1 Breakwater" }),
	);
	expect(router.state.location.pathname).toBe(
		`/carrera/serie/${encodeURIComponent(semi.id)}`,
	);
});

test("the series and «Ver cuadro» open the bracket by keyboard", async () => {
	for (const name of [
		/^Sunspoke contra Nightjar, Liga Rift, Playoffs, Bo5, 16 feb$/,
		"Ver cuadro",
	]) {
		const { router, user } = await open({ slots: [semi, other], ...own });
		screen.getByRole("button", { name }).focus();
		await user.keyboard("{Enter}");
		expect(router.state.location.pathname).toBe(
			`/carrera/competicion/${LEAGUE}`,
		);
		expect(router.state.location.search).toMatchObject({
			stage: "playoffs",
			view: "bracket",
		});
		cleanup();
	}
});

test("each team of the bracket has the place it came with", async () => {
	const lines = [semi, other, final()];
	const seeds = { shoal: { place: 1 }, breakwater: { place: 4 } };
	await open({ slots: lines, seeds, ...own });
	const row = region("Playoffs").getByRole("button", {
		name: "Semifinal 1: Shoal, primero de la fase regular 3 a 1 Breakwater, cuarto de la fase regular",
	});
	expect(within(row).getByText("1.º")).toBeTruthy();
	expect(within(row).getByText("4.º")).toBeTruthy();
	// Without its place, a team has its name alone.
	const next = region("Playoffs").getByRole("button", { name: /^Semifinal 2/ });
	expect(next.textContent).not.toContain("º");
});

test("a numbered round never puts two numbers together", async () => {
	const lower = slot(46, ["sunspoke", "nightjar"], {
		round: { kind: "lowerRound", n: 2, index: 1 },
	});
	await open({ slots: [semi, lower], ...own });
	const row = region("Playoffs").getByRole("button", {
		name: "Ronda inferior 2, serie 1: Sunspoke contra Nightjar, 16 feb",
	});
	// The row has no room for more than the round.
	expect(within(row).getByText("Ronda inferior 2")).toBeTruthy();
});

test("a team that never got in sees them too, with its season over", async () => {
	await open({ slots: [semi, other], league: "live" });
	expect(hero().getByText("Tu temporada ha terminado")).toBeTruthy();
	expect(screen.queryByText("No te quedan series esta temporada.")).toBeNull();
});

test("the own series is back in six days, not in seven", async () => {
	const slots = [semi, other];
	await open({ slots, next: { day: 51, opponent: "flintwake" } });
	expect(region("Próxima serie").getByText("Flintwake")).toBeTruthy();
	expect(screen.queryByRole("region", { name: HERO })).toBeNull();
	cleanup();
	await open({ slots, next: { day: 52, opponent: "flintwake" } });
	expect(hero().getByText(/^Vuelves a jugar el 22 de febrero/)).toBeTruthy();
});

test("a rival to be decided has its place in both cards", async () => {
	await open({ slots: [semi, final()], ...own });
	expect(hero().getByRole("button", { name: "Shoal" })).toBeTruthy();
	expect(hero().getByText("Por decidir")).toBeTruthy();
	expect(
		hero().getByRole("button", { name: /^Shoal contra Por decidir, / }),
	).toBeTruthy();
});

test("an event that has not started does not say it is being played", async () => {
	await open({
		slots: [slot(60, [null, null]), final({ day: 62, teams: [null, null] })],
		league: "pending",
	});
	const card = region("Próximo torneo, sin tu equipo");
	expect(card.getAllByText("Por decidir")).toHaveLength(2);
	expect(card.queryByText("Rival por decidir")).toBeNull();
});

test("Worlds shows its table with the teams of the league marked", async () => {
	const swiss = (teams: [string, string]) =>
		slot(46, teams, {
			competition: "worlds",
			stage: "swiss",
			round: { kind: "swiss", n: 2 },
			bestOf: 1,
		});
	const { router, user } = await open({
		slots: [
			swiss(["longreach", "switchyard"]),
			swiss(["flintwake", "sunspoke"]),
		],
		league: "finished",
		worlds: [stage("swiss", "swiss", "live", { stage: "swiss" })],
	});
	// The series with a team of the league goes first.
	expect(hero().getByRole("button", { name: "Sunspoke" })).toBeTruthy();
	const rows = region("Swiss").getAllByRole("row").slice(1);
	expect(rows).toHaveLength(5);
	for (const [index, name] of [
		"Longreach",
		"Sunspoke",
		"Nightjar",
		"Breakwater",
		"Shoal",
	].entries())
		expect(
			within(rows[index] as HTMLElement).getByRole("button", { name }),
		).toBeTruthy();
	expect(rows.map((row) => row.hasAttribute("data-marked"))).toEqual([
		false,
		true,
		true,
		true,
		true,
	]);
	await user.click(
		region("Swiss").getByRole("button", { name: "Ver clasificación" }),
	);
	expect(router.state.location.pathname).toBe("/carrera/competicion/worlds");
});

test("an international without teams of the league shows all the same", async () => {
	await open({
		slots: [
			slot(46, ["longreach", "switchyard"], {
				competition: "worlds",
				stage: "knockout",
			}),
		],
		league: "finished",
		worlds: [stage("knockout", "singleElim", "live", { stage: "knockout" })],
	});
	expect(hero().getByRole("button", { name: "Longreach" })).toBeTruthy();
	expect(hero().getByText("Worlds")).toBeTruthy();
	expect(region("Fase eliminatoria")).toBeTruthy();
});

test("the champion stays until the next thing starts", async () => {
	const last = final({
		teams: ["shoal", "sunspoke"],
		status: "played",
		winner: "sunspoke",
		score: [2, 3],
	});
	const { router, user } = await open({
		slots: [semi, last],
		league: "finished",
		day: 55,
		...own,
	});
	const card = region("Campeón");
	expect(card.getByRole("button", { name: "Sunspoke" })).toBeTruthy();
	expect(
		card.getByText("Vuelves a jugar el 1 de abril contra Flintwake"),
	).toBeTruthy();
	expect(region("Playoffs").getAllByRole("listitem")).toHaveLength(2);
	await user.click(
		card.getByRole("button", { name: "Final: Sunspoke 3 a 2 Shoal" }),
	);
	expect(router.state.location.pathname).toBe(
		`/carrera/serie/${encodeURIComponent(last.id)}`,
	);
});

test("without an event, or with the team still in it, all stays as it was", async () => {
	await open({ slots: [] });
	expect(
		region("Próxima serie").getByText("No te quedan series esta temporada."),
	).toBeTruthy();
	cleanup();
	await open({
		slots: [semi, other],
		ahead: [{ competition: LEAGUE, stage: "playoffs" }],
		...own,
	});
	expect(region("Próxima serie").getByText("Flintwake")).toBeTruthy();
});

test("the way back says what is known of it", async () => {
	const slots = [semi, other];
	for (const [more, text] of [
		[{ next: { opponent: null } }, "Vuelves a jugar el 1 de abril"],
		[
			{
				slots: [...slots, played(43, ["shoal", "forge"])],
				worlds: [stage("swiss", "swiss", "pending", { stage: "swiss" })],
			},
			"Tu próxima serie está por decidir",
		],
		[
			{
				ahead: [{ competition: "worlds", stage: "swiss" }],
				worlds: [stage("swiss", "swiss", "pending", { stage: "swiss" })],
			},
			"Vuelves a jugar en Worlds",
		],
	] as [Partial<Parameters<typeof open>[0]>, string][]) {
		await open({ slots, ...more });
		expect(hero().getByText(text), text).toBeTruthy();
		cleanup();
	}
});

test("it reads in English", async () => {
	await open({ slots: [semi, other], locale: "en-US", ...own });
	const card = region("Now playing, without your team");
	expect(
		card.getByText("You play again on April 1 against Flintwake"),
	).toBeTruthy();
	expect(
		screen.getByRole("button", {
			name: "Semifinal 1: Shoal 3 to 1 Breakwater",
		}),
	).toBeTruthy();
});

test("nobody follows an event without a club or once the season is over", async () => {
	const { core } = await open({ slots: [semi, other], sacked: true });
	expect(region("Sin equipo")).toBeTruthy();
	expect(screen.queryByRole("region", { name: HERO })).toBeNull();
	expect(
		core.query.mock.calls.some(([q]) => q.kind === "competition.ahead"),
	).toBe(false);
});
