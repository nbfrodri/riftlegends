import type { QueryViews } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { hold, withView } from "./with-view";

// Plan 12, D1 (#2034): the MSI gives two leagues a place at Worlds. If one is
// the user's, «Continuar» stops and says so; otherwise, an alert on Inicio.

vi.setConfig({ testTimeout: 60_000 });

// The ceremony is tested on its own (#713): here only when it opens.
vi.mock("../src/renderer/competition/draw/stage-draw-ceremony", () => ({
	StageDrawCeremony: ({ onClose }: { onClose: () => void }) => (
		<div role="dialog" aria-label="Sorteo">
			<button type="button" onClick={onClose}>
				Cerrar
			</button>
		</div>
	),
}));

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();

type Overview = QueryViews["season.overview"];
type Home = NonNullable<QueryViews["career.overview"]>;
type Apis = ReturnType<typeof careers.apis>;
/** How many commands of a kind the core has got. */
type Sent = (kind: string) => number;

/** The window of the MSI's last stage goes on after its last series. */
const WINDOW_END = 20;

const dayPlayed = (sent: Sent) => sent("season.playDay") > 0;
const always = () => true;

/**
 * The career's season with an MSI whose last series is on day `lastDay` and
 * whose places are known once `known` says so.
 */
async function open({
	mine,
	known = dayPlayed,
	lastDay = 0,
	home: change = () => ({}),
	drawn = false,
	locale = "es-ES",
	create = true,
	before = () => {},
}: {
	mine: boolean | ((sent: Sent) => boolean);
	known?: (sent: Sent) => boolean;
	lastDay?: number;
	/** What the career's home says instead. */
	home?: (sent: Sent) => Partial<Home>;
	/** A draw is known at the same time as the places. */
	drawn?: boolean;
	locale?: string;
	/** The test has created the career itself. */
	create?: boolean;
	before?: (apis: Apis) => void;
}) {
	if (create) careers.create({ name: "Forge" });
	const apis = careers.apis();
	const sent: Sent = (kind) =>
		apis.core.send.mock.calls.filter(([command]) => command.kind === kind)
			.length;
	const played = () => sent("season.playDay");
	const event = (id: string, startDay: number) => ({
		id,
		status: "pending" as const,
		stages: [
			{
				stage: "bracket",
				play: "doubleElim" as const,
				status: "pending" as const,
				startDay,
				endDay: startDay + WINDOW_END,
			},
		],
		draws: [],
	});
	withView(
		apis,
		"season.overview",
		(view): Overview => ({
			...view,
			competitions: [
				...view.competitions,
				{
					...event("msi", 0),
					draws: drawn
						? [
								{
									stage: "bracket",
									stages: ["bracket"],
									status: known(sent)
										? ("ready" as const)
										: ("waiting" as const),
								},
							]
						: [],
				},
				{
					...event("worlds", 300),
					...(known(sent) && {
						extraPlaces: {
							by: "msi",
							day: lastDay,
							leagues: [
								{
									league: "LCK",
									team: "forge",
									champion: true,
									places: 4,
									mine: typeof mine === "function" ? mine(sent) : mine,
								},
								{
									league: "LPL",
									team: "shoal",
									champion: false,
									places: 4,
									mine: false,
								},
							],
						},
					}),
				},
			],
		}),
	);
	// The meeting of the season's start is not what is tested here.
	withView(
		apis,
		"career.overview",
		(home) =>
			home && {
				...home,
				objectives: [],
				...change(sent),
			},
	);
	before(apis);
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	return { ...opened, played, sent };
}

/** The user's latest series, played on `day`. */
const playedOn = (day: number): Partial<Home> => ({
	recent: [
		{
			series: "s1",
			competition: "rift-league",
			stage: "regular",
			day,
			opponent: "shoal",
			score: [2, 0],
			won: true,
		},
	],
});

const copyFailed = (apis: Apis) =>
	withView(apis, "career.copyStatus", () => ({
		copying: false,
		failed: "disk-full",
	}));

const PLACES = "La LCK gana una plaza para Worlds";
const NOTICE = "LCK y LPL ganan plaza para Worlds";
const dialog = (name: string | RegExp) =>
	screen.findByRole("dialog", { name }, { timeout: 30_000 });
const close = (within_: HTMLElement) =>
	within(within_).getByRole("button", { name: "Cerrar" });

describe.each([
	{
		locale: "es-ES",
		title: "La LCK gana una plaza para Worlds",
		champion: /^LCK.*Tu liga.*Forge, campeón del MSI.*4 equipos/,
		second: /^LPL.*Shoal, de la segunda mejor región.*4 equipos/,
		close: "Cerrar",
		series: /^Tu serie contra /,
	},
	{
		locale: "en-US",
		title: "The LCK wins a place at Worlds",
		champion: /^LCK.*Your league.*Forge, the MSI champion.*4 teams/,
		second: /^LPL.*Shoal, of the second-best region.*4 teams/,
		close: "Close",
		series: /^Your series against /,
	},
])("the user's league wins a place, in $locale", (text) => {
	test("«Continuar» stops at it with both leagues, and the next one goes on", async () => {
		const { user, next, played, router } = await open({
			mine: true,
			locale: text.locale,
		});
		await next();
		const dialog = await screen.findByRole("dialog", { name: text.title });
		expect(router.state.location.pathname).toBe("/carrera");
		const [first, second, ...rest] = within(dialog).getAllByRole("listitem");
		expect(rest).toEqual([]);
		expect(first?.textContent).toMatch(text.champion);
		expect(second?.textContent).toMatch(text.second);
		const before = played();
		await user.click(within(dialog).getByRole("button", { name: text.close }));
		expect(screen.queryByRole("dialog", { name: text.title })).toBeNull();
		await next();
		await screen.findByRole(
			"dialog",
			{ name: text.series },
			{ timeout: 30_000 },
		);
		expect(played()).toBeGreaterThanOrEqual(before);
		expect(screen.queryByRole("dialog", { name: text.title })).toBeNull();
	});
});

test("a career opened after the MSI does not say it again", async () => {
	const { next } = await open({ mine: true, known: always });
	await next();
	await screen.findByRole(
		"dialog",
		{ name: /^Tu serie contra / },
		{ timeout: 30_000 },
	);
	expect(screen.getAllByRole("dialog")).toHaveLength(1);
});

describe("other leagues win the places", () => {
	test.each([
		[
			"es-ES",
			"Avisos",
			"LCK y LPL ganan plaza para Worlds",
			"Gracias a Forge y Shoal. Tu liga no gana ninguna.",
		],
		[
			"en-US",
			"Alerts",
			"LCK and LPL win a place at Worlds",
			"Thanks to Forge and Shoal. Your league wins none.",
		],
	])("in %s, an alert on Inicio", async (locale, name, says, detail) => {
		await open({ mine: false, known: always, locale });
		const list = within(await screen.findByRole("list", { name }));
		const alert = (await list.findByText(says)).closest("li");
		expect(alert?.textContent).toContain(detail);
	});

	test("«Continuar» goes on to the user's series", async () => {
		const { next } = await open({ mine: false });
		await next();
		await screen.findByRole(
			"dialog",
			{ name: /^Tu serie contra / },
			{ timeout: 30_000 },
		);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});

	test.each([
		["on the last day of the MSI keeps", 3, 1],
		["after it, still in its window, takes away", 4, 0],
	])("a series of the user's %s the alert", async (_, day, alerts) => {
		await open({
			mine: false,
			known: always,
			lastDay: 3,
			home: () => playedOn(day),
		});
		await screen.findByRole("region", { name: "Ranking mundial" });
		expect(screen.queryAllByText(NOTICE)).toHaveLength(alerts);
	});

	test("a user without a club is not told", async () => {
		await open({
			mine: false,
			known: always,
			home: () => ({ sacked: { season: 2026, reason: "grave" } }),
			before: copyFailed,
		});
		await screen.findByText(/^No se pudo hacer la copia/);
		expect(screen.queryByText(NOTICE)).toBeNull();
	});

	test("the alert goes after what went wrong and before the managers' news", async () => {
		await open({
			mine: false,
			known: always,
			before: (apis) => {
				copyFailed(apis);
				withView(apis, "career.managerNews", () => [
					{ team: "shoal", former: false, sacked: null, hired: null },
				]);
			},
		});
		const list = await screen.findByRole("list", { name: "Avisos" });
		await waitFor(() =>
			expect(
				within(list)
					.getAllByRole("listitem")
					.map(({ textContent }) => textContent),
			).toEqual([
				expect.stringMatching(/^No se pudo hacer la copia/),
				expect.stringMatching(/^LCK y LPL ganan plaza/),
				expect.stringContaining("Shoal"),
			]),
		);
	});

	test("moving to a club of a league that won one takes the alert away, and it is not told again", async () => {
		mySeries.set("simulate");
		const [id] = careers.create({ name: "Forge", league: 4 });
		careers.edit(id as string, (state) => {
			state.offers = [
				{
					offerId: "offer-2026-0-shoal",
					team: "shoal",
					expires: 300,
					kind: "preseason",
				},
			];
		});
		const { user, sidebar } = await open({
			create: false,
			mine: (sent) => sent("career.acceptOffer") > 0,
			home: () => playedOn(0),
		});
		await user.click(await sidebar.findByRole("button", { name: "Un día" }));
		expect(await screen.findByText(NOTICE)).toBeTruthy();
		const offers = await screen.findByRole("button", { name: "Ver ofertas" });
		await waitFor(() => expect(offers).toHaveProperty("disabled", false));
		await user.click(offers);
		await user.click(
			await screen.findByRole("button", { name: /^Aceptar la oferta de/ }),
		);
		await user.click(
			await screen.findByRole("button", { name: "Aceptar oferta" }),
		);
		await user.click(close(await dialog("Reunión con la directiva")));
		await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("one dialog at a time", () => {
	test("the place, then the user's series that waits the same day", async () => {
		let waits = false;
		const { user, next } = await open({
			mine: true,
			known: () => waits,
			before: ({ core }) =>
				core.subscribe((facts) => {
					waits ||= facts.some(
						({ type }) => type === "competition.seriesPending",
					);
				}),
		});
		await next();
		const places = await dialog(PLACES);
		expect(screen.getAllByRole("dialog")).toEqual([places]);
		await user.click(close(places));
		await dialog(/^Tu serie contra /);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});

	test("the draw, then the place", async () => {
		const { user, next } = await open({ mine: true, drawn: true });
		await next();
		const draw = await dialog("Sorteo");
		expect(screen.getAllByRole("dialog")).toEqual([draw]);
		await user.click(close(draw));
		await dialog(PLACES);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});

	test("won in the user's own series: «Continuar» leaves its result for the board's verdict, then the place", async () => {
		const simulated = (sent: Sent) => sent("season.simulateSeries") > 0;
		const { user, next, router, core, played } = await open({
			mine: true,
			known: simulated,
			home: (sent) => ({
				objectives: [
					{
						id: "rift-league",
						kind: "placement",
						competition: "rift-league",
						target: "top4",
						...(simulated(sent)
							? { status: "met", placement: 3 }
							: { status: "pending" }),
					} as Home["objectives"][number],
				],
			}),
		});
		await next();
		await user.click(close(await dialog("Reunión con la directiva")));
		await next();
		await user.click(
			within(await dialog(/^Tu serie contra /)).getByRole("button", {
				name: "Que lo juegue el coach",
			}),
		);
		await waitFor(() =>
			expect(router.state.location.pathname).toMatch(/^\/carrera\/serie\//),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		const days = played();
		const release = hold(core, "career.overview");
		await next();
		await screen.findByRole("region", { name: "Ranking mundial" });
		expect(router.state.location.pathname).toBe("/carrera");
		// What the board has to say is not known yet: nothing opens before it.
		expect(screen.queryByRole("dialog")).toBeNull();
		release();
		const meeting = await dialog("Reunión con la directiva");
		expect(screen.getAllByRole("dialog")).toEqual([meeting]);
		await user.click(close(meeting));
		await dialog(PLACES);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		expect(played()).toBe(days);
	});
});
