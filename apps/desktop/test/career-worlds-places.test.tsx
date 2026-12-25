import type { QueryViews } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// Plan 12, D1 (#2034): the MSI gives two leagues a place at Worlds. If one is
// the user's, «Continuar» stops and says so; otherwise, an alert on Inicio.

vi.setConfig({ testTimeout: 60_000 });

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();

type Overview = QueryViews["season.overview"];

/**
 * The career's season with an MSI that ends on its day `end`, whose places
 * are known once `known` days are played.
 */
async function open({
	mine,
	known = 1,
	end = 0,
	playedOn,
	locale = "es-ES",
}: {
	mine: boolean;
	known?: number;
	end?: number;
	/** The day of the user's latest series. */
	playedOn?: number;
	locale?: string;
}) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	const played = () =>
		apis.core.send.mock.calls.filter(([{ kind }]) => kind === "season.playDay")
			.length;
	const event = (id: string, startDay: number) => ({
		id,
		status: "pending" as const,
		stages: [
			{
				stage: "bracket",
				play: "doubleElim" as const,
				status: "pending" as const,
				startDay,
				endDay: startDay,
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
				event("msi", end),
				{
					...event("worlds", 300),
					...(played() >= known && {
						extraPlaces: {
							by: "msi",
							leagues: [
								{
									league: "LCK",
									team: "forge",
									champion: true,
									places: 4,
									mine,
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
				...(playedOn !== undefined && {
					recent: [
						{
							series: "s1",
							competition: "rift-league",
							stage: "regular",
							day: playedOn,
							opponent: "shoal",
							score: [2, 0],
							won: true,
						},
					],
				}),
			},
	);
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	return { ...opened, played };
}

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
	const { next } = await open({ mine: true, known: 0 });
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
		await open({ mine: false, known: 0, locale });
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
		["before the MSI ends keeps", 3, 1],
		["after it takes away", 4, 0],
	])("a series of the user's %s the alert", async (_, day, alerts) => {
		await open({ mine: false, known: 0, end: 3, playedOn: day });
		await screen.findByRole("region", { name: "Ranking mundial" });
		expect(screen.queryAllByText(/ganan plaza para Worlds/)).toHaveLength(
			alerts,
		);
	});
});
