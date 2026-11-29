import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "../src/renderer/router";
import { TournamentScreen } from "../src/renderer/tournament/tournament-screen";
import { hostCore, renderWithCore } from "./season-core";

// Plan 33, SV20 and SV21 (#715) on the screens that advance: «Competición»
// (the exhibition season) and «Torneo» watching MSI. The ceremony itself is
// tested on its own (#713); here a stand-in says which draw it opens.

vi.mock("../src/renderer/competition/draw/stage-draw-ceremony", () => ({
	StageDrawCeremony: ({
		competition,
		stage,
		end,
		onClose,
	}: {
		competition: string;
		stage: string;
		end: string;
		onClose: () => void;
	}) => (
		<div role="dialog" aria-label={`Draw ${competition} ${stage}`}>
			<button type="button" onClick={onClose}>
				{end === "continue" ? "Continue" : "Close"}
			</button>
		</div>
	),
}));

vi.setConfig({ testTimeout: 120_000 });

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

/** The screen alone under a router, as in the setup tests: no asset provider. */
const tournamentRouter = () =>
	createRouter({
		routeTree: createRootRoute({ component: () => <TournamentScreen /> }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});

const advance = () => screen.getByRole("group", { name: "Advance" });
const button = (name: string) =>
	within(advance()).getByRole("button", { name });
const playedDays = (api: ReturnType<typeof hostCore>) =>
	api.send.mock.calls
		.filter(([command]) => command.kind === "season.playDay")
		.map(([command]) => (command.payload as { day: number }).day);

/** Gives the fictional league a draw that is known once its first stage ends. */
function leagueWithDraw() {
	const api = hostCore();
	const query = api.query.getMockImplementation() as (
		q: unknown,
	) => Promise<{ ok: boolean; view?: unknown }>;
	api.query.mockImplementation((async (q: { kind: string }) => {
		const result = await query(q);
		if (q.kind === "season.overview" && result.ok) {
			const view = result.view as {
				competitions: {
					stages: { stage: string; status: string }[];
					draws: { stage: string; stages: string[]; status: string }[];
				}[];
			};
			for (const competition of view.competitions) {
				const first = competition.stages[0];
				competition.draws = [
					{
						stage: "playoffs",
						stages: ["playoffs"],
						status: first?.status === "finished" ? "ready" : "waiting",
					},
				];
			}
		}
		return result;
	}) as never);
	return api;
}

describe("SV20 and SV21: the advance stops at a draw and goes on after it", () => {
	test("«Competición»: the exhibition season opens the ceremony and goes on", async () => {
		const api = leagueWithDraw();
		await renderWithCore(
			<RouterProvider router={createAppRouter("/competicion")} />,
			api,
		);
		await screen.findByRole(
			"list",
			{ name: "Competitions" },
			{ timeout: 30_000 },
		);
		const user = userEvent.setup();
		await user.click(button("Whole season"));
		const dialog = await screen.findByRole(
			"dialog",
			{ name: "Draw rift-league playoffs" },
			{ timeout: 60_000 },
		);
		const stoppedAt = Math.max(...playedDays(api));
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(Math.max(...playedDays(api))).toBe(stoppedAt);
		await user.click(within(dialog).getByRole("button", { name: "Continue" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		// The same run goes on alone to the end of the season.
		await within(advance()).findByRole(
			"button",
			{ name: "New season" },
			{ timeout: 60_000 },
		);
		expect(Math.max(...playedDays(api))).toBeGreaterThan(stoppedAt);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("«Torneo», watching MSI: the bracket draw stops the run after the play-in", async () => {
		const api = hostCore();
		await renderWithCore(
			<RouterProvider router={tournamentRouter()} />,
			api,
			"en-US",
			"real",
		);
		const user = userEvent.setup();
		const start = await screen.findByRole(
			"button",
			{ name: "Start tournament" },
			{ timeout: 30_000 },
		);
		await waitFor(() => expect(start.hasAttribute("disabled")).toBe(false));
		await user.click(start);
		await screen.findByRole("heading", { level: 1, name: "MSI" });
		await user.click(button("Whole tournament"));
		const dialog = await screen.findByRole(
			"dialog",
			{ name: "Draw msi bracket" },
			{ timeout: 90_000 },
		);
		const stoppedAt = Math.max(...playedDays(api));
		await user.click(within(dialog).getByRole("button", { name: "Continue" }));
		// The same run goes on alone to the end: the champion screen.
		await screen.findByRole(
			"button",
			{ name: "New tournament" },
			{ timeout: 90_000 },
		);
		expect(Math.max(...playedDays(api))).toBeGreaterThan(stoppedAt);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("«Torneo», First Stand: its groups, drawn at the start, open before the first day", async () => {
		const api = hostCore();
		await renderWithCore(
			<RouterProvider router={tournamentRouter()} />,
			api,
			"en-US",
			"real",
		);
		const user = userEvent.setup();
		const format = await screen.findByRole(
			"radiogroup",
			{ name: "Format" },
			{ timeout: 30_000 },
		);
		await user.click(
			within(format).getByRole("radio", { name: "First Stand" }),
		);
		const start = screen.getByRole("button", { name: "Start tournament" });
		await waitFor(() => expect(start.hasAttribute("disabled")).toBe(false));
		await user.click(start);
		await screen.findByRole("heading", { level: 1, name: "First Stand" });
		// Nothing opens until the user advances.
		expect(screen.queryByRole("dialog")).toBeNull();
		await user.click(button("Whole tournament"));
		const dialog = await screen.findByRole("dialog", {
			name: "Draw first-stand groupA",
		});
		expect(playedDays(api)).toEqual([]);
		await user.click(within(dialog).getByRole("button", { name: "Continue" }));
		await screen.findByRole(
			"button",
			{ name: "New tournament" },
			{ timeout: 90_000 },
		);
		expect(playedDays(api).length).toBeGreaterThan(0);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
