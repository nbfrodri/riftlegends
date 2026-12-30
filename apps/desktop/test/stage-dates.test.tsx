import { CONTRACT_VERSION, competitionViews } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { createAppRouter } from "../src/renderer/router";
import { hostCore, renderWithCore } from "./season-core";

// The days of a stage in its competition's screen (#2233): from its first to
// its last series, as the calendar has them.

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

type Overview = ReturnType<typeof competitionViews.overview.parse>;

async function openStage(
	locale: string,
	change: (view: Overview) => Overview = (view) => view,
) {
	const api = hostCore();
	const query = api.query.getMockImplementation();
	if (!query) throw new Error("no query");
	let sessionId = 0;
	api.query.mockImplementation(async (asked) => {
		const result = await query(asked);
		if (!result.ok) return result;
		if (asked.kind !== "season.overview") return result;
		sessionId = asked.sessionId;
		const view = change(competitionViews.overview.parse(result.view));
		return { ...result, view };
	});
	await renderWithCore(
		<RouterProvider
			router={createAppRouter("/sandbox/rift-league?stage=regular")}
		/>,
		api,
		locale,
	);
	await screen.findByRole(
		"combobox",
		{ name: /Stage|Fase/ },
		{ timeout: 30_000 },
	);
	const schedule = await query({
		v: CONTRACT_VERSION,
		kind: "competition.schedule",
		sessionId,
		params: {},
	});
	if (!schedule.ok) throw new Error("no schedule");
	return competitionViews.schedule
		.parse(schedule.view)
		.filter(({ stage }) => stage === "regular")
		.map(({ day }) => day);
}

const dateIn = (locale: string, day: number) =>
	new Intl.DateTimeFormat(locale.slice(0, 2), {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(Date.UTC(2026, 0, 1 + day));

test.each([
	["en-US", (from: string, to: string) => `From ${from} to ${to}`],
	["es-ES", (from: string, to: string) => `Del ${from} al ${to}`],
])(
	"%s: from the first to the last series of the stage",
	async (locale, says) => {
		const days = await openStage(locale);
		expect(days.length).toBeGreaterThan(1);
		const text = says(
			dateIn(locale, Math.min(...days)),
			dateIn(locale, Math.max(...days)),
		);
		expect(screen.getByText(text)).toBeTruthy();
	},
);

test.each([
	["en-US", "On Feb 5"],
	["es-ES", "El 5 feb"],
])("%s: a stage of a single day tells only that day", async (locale, text) => {
	await openStage(locale, (view) => ({
		...view,
		competitions: view.competitions.map((competition) => ({
			...competition,
			stages: competition.stages.map((stage) => ({
				...stage,
				startDay: 35,
				endDay: 35,
			})),
		})),
	}));
	expect(screen.getByText(text)).toBeTruthy();
});
