import type { DraftView } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { client } from "../src/core-host/career.fixtures";
import { createCoreHost } from "../src/core-host/host";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { TournamentRun } from "../src/renderer/tournament/tournament-run";
import { fakeAssets } from "./fake-assets";
import { quickOdds } from "./quick-odds";
import { hostCore, renderWithCore } from "./season-core";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(quickOdds);
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

// #2254, with the real core: leaving the user's series of a tournament, by the
// main menu or by Settings, comes back to the same step; a map being watched
// is neither skipped nor told.

const slow = { timeout: 20_000 };
const button = (name: string) => screen.findByRole("button", { name }, slow);
const press = async (name: string) => fireEvent.click(await button(name));
const heading = (name: string) =>
	screen.findByRole("heading", { name, level: 1 }, slow);
const clock = () => screen.findByRole("timer", { name: "Game clock" }, slow);
const inBar = (name: string) =>
	within(screen.getByRole("navigation", { name: "Mode sections" })).getByRole(
		"button",
		{ name },
	);

/** A two-team final, played by the coach up to `stage` before the screen opens. */
async function open(stage: string, bestOf = 3) {
	const host = createCoreHost();
	const game = client(host, "season");
	const humanTeam = "forge";
	game.send("tournament.create", {
		year: 2026,
		seed: 5,
		format: { kind: "custom", stages: [{ type: "singleElim", bestOf }] },
		teams: [humanTeam, "shoal"],
		humanTeam,
	});
	const { day } = game.query("season.overview", {});
	const series = game
		.send("season.playDay", { day })
		.find((fact) => fact.type === "competition.seriesPending")?.series;
	if (typeof series !== "string") throw new Error("no final");
	const facts = game.send("season.playSeries", { series, timer: false });
	for (;;) {
		const { turn } = game.query("draft.view", {}) as unknown as DraftView;
		if (!turn) break;
		const mine = turn.team === humanTeam;
		if (mine && stage === "side" && turn.action === "side") break;
		if (mine && stage === "draft" && turn.action === "ban") break;
		facts.push(...game.send("draft.ai", mine ? { coach: true } : {}));
	}
	const api = hostCore(undefined, host);
	const router = createAppRouter();
	const { client: cache } = await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		api,
	);
	const { sessionId } = game;
	cache.setQueryData(["tournament", "session"], sessionId);
	cache.setQueryData<TournamentRun>(["tournament", "run", sessionId], {
		season: { sessionId, position: { current: game.position() } },
		humanTeam,
		pending: null,
		playing: { series, facts },
		hub: false,
	});
	await router.navigate({ to: "/torneo" });
	if (stage === "side") {
		await press("Confirm choice");
		await button("Go to draft");
	}
	if (stage === "roles") await press("Back to roles");
	if (stage === "match" || stage === "result") {
		await press("Play");
		await clock();
		if (stage === "result") {
			await press("Skip to end");
			await press("View result");
		}
	}
	return api;
}

/** The step, its title and where the question says the user will go on. */
const stages = [
	["side", "Side and order", "side and order selection for game 1"],
	["draft", "Draft", "the draft for game 1"],
	["roles", "Roles", "role assignment for game 1"],
	["plan", "Game plan", "the game plan for game 1"],
	["match", "Match in progress", "the start of game 1"],
	["result", "Result", "the result of game 1"],
] as const;

/** «Main menu», the question about `place`, and the tournament again. */
async function throughMenu(place: string) {
	fireEvent.click(inBar("Main menu"));
	await screen.findByRole(
		"alertdialog",
		{
			name: "Leave for the main menu?",
			description: `You’ll resume at ${place}. Closing the app ends the tournament.`,
		},
		slow,
	);
	await press("Exit to menu");
	await press("Tournament");
}

/** Settings and «Back», which never ask. */
async function throughSettings() {
	fireEvent.click(inBar("Settings"));
	await heading("Settings");
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await press("Back");
}

/** What only the step the user left shows, under the title it shares. */
async function sameStep(stage: string, title: string) {
	await heading(title);
	if (stage === "side") await button("Go to draft");
	if (stage === "result") await button("Next game");
}

test.each(stages)("%s goes on after the main menu", async (...step) => {
	const [stage, title, place] = step;
	await open(stage);
	await heading(title);
	await throughMenu(place);
	await sameStep(stage, title);
});

test.each(stages)("%s goes on after Settings", async (stage, title) => {
	await open(stage);
	await heading(title);
	await throughSettings();
	await sameStep(stage, title);
});

test("a map being watched waits at its second behind Settings and starts again after the menu", async () => {
	const api = await open("match");
	const shown = await clock();
	await waitFor(() => expect(shown.textContent).not.toBe("00:00"), slow);
	await press("Pause");
	const before = shown.textContent;
	await throughSettings();
	await button("Resume");
	expect((await clock()).textContent).toBe(before);

	await press("Skip to end");
	const end = (await clock()).textContent;
	await throughMenu("the start of game 1");
	await button("Pause");
	expect((await clock()).textContent).toMatch(/^00:/);
	await press("Skip to end");
	expect((await clock()).textContent).toBe(end);
	await press("View result");
	await button("Next game");
	// The core played it once: it is the same game.
	expect(
		api.send.mock.calls.filter(([command]) => command.kind === "match.play"),
	).toHaveLength(1);
});

test("«Keep playing» stays in the series", async () => {
	await open("plan");
	await heading("Game plan");
	fireEvent.click(inBar("Main menu"));
	await press("Keep playing");
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	await heading("Game plan");
});

test("the final is not told until the user has watched it", async () => {
	await open("match", 1);
	await clock();
	for (const leave of [
		throughSettings,
		() => throughMenu("the start of game 1"),
	]) {
		await leave();
		await clock();
		expect(screen.queryByRole("heading", { name: "Result" })).toBeNull();
		expect(screen.queryByText(/^Champion of/)).toBeNull();
		expect(screen.queryByRole("radio", { name: "Standings" })).toBeNull();
	}
	await press("Skip to end");
	await press("View result");
	await button("Back to the tournament");
	// Decided and seen: nothing is left to go on with, so nothing is asked.
	fireEvent.click(inBar("Main menu"));
	await press("Tournament");
	await press("Back to the tournament");
	await screen.findByText("Champion of Custom tournament", {}, slow);
});
