import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCoreHost } from "../src/core-host/host";
import { createAppRouter } from "../src/renderer/router";
import { hostCore, renderWithCore } from "./season-core";

// Plan 31, U4 (schedule and results) and U5 (a played series, read-only), with
// the calendar of #593. The calendar's own views: competition-calendar.test.

vi.setConfig({ testTimeout: 60_000 });

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

async function openSchedule(api = hostCore(), path = "/sandbox") {
	await renderWithCore(<RouterProvider router={createAppRouter(path)} />, api);
	const user = userEvent.setup();
	await screen.findByRole(
		"list",
		{ name: "Competitions" },
		{ timeout: 30_000 },
	);
	return { user, api };
}

async function toSchedule(user: ReturnType<typeof userEvent.setup>) {
	await user.click(
		await screen.findByRole("button", { name: "Open Rift League" }),
	);
	await user.click(await screen.findByRole("radio", { name: "Schedule" }));
	return screen.findByRole("grid");
}

const cell = (day: number) =>
	screen
		.getByRole("grid")
		.querySelector<HTMLElement>(`[role="gridcell"][data-day="${day}"]`);
const blocks = () => [
	...screen.getByRole("grid").querySelectorAll<HTMLElement>("[data-series]"),
];

describe("schedule (U4, #593)", () => {
	it("opens on today's week with today marked and the format of each series", async () => {
		const { user } = await openSchedule();
		await toSchedule(user);
		const today = cell(7) as HTMLElement;
		expect(today.getAttribute("aria-current")).toBe("date");
		expect(within(today).getByText("Today")).toBeTruthy();
		expect(
			(screen.getByRole("radio", { name: "Week" }) as HTMLInputElement).checked,
		).toBe(true);
		// Not played yet: the format instead of a score, and nothing to open.
		expect(within(today).getAllByText("Bo1").length).toBe(
			today.querySelectorAll("[data-group]").length,
		);
		expect(within(today).queryByRole("button")).toBeNull();
	});

	it("filters by team and by competition", async () => {
		const { user } = await openSchedule();
		await toSchedule(user);
		// The week shows every series of its days (the month, one per day).
		const all = blocks().length;
		await user.click(screen.getByRole("combobox", { name: "Team" }));
		// #1018: the chosen team is framed, not filled: its logo keeps its colours.
		expect(
			(await screen.findByRole("option", { name: "All teams" })).classList,
		).toContain("data-selected:text-action");
		await user.click(await screen.findByRole("option", { name: "Forge" }));
		await waitFor(() => expect(blocks().length).toBeLessThan(all));
		for (const block of blocks()) expect(block.textContent).toContain("Forge");

		const competition = screen.getByRole("combobox", { name: "Competition" });
		expect(competition.textContent).toContain("Rift League");
		// With every competition, each series says which one it belongs to.
		await user.click(screen.getByRole("radio", { name: "Week" }));
		expect(
			within(cell(7) as HTMLElement).queryByText("Rift League"),
		).toBeNull();
		await user.click(competition);
		await user.click(
			await screen.findByRole("option", { name: "All competitions" }),
		);
		await waitFor(() =>
			expect(
				within(cell(7) as HTMLElement).getAllByText("Rift League").length,
			).toBeGreaterThan(0),
		);
	});

	it("shows the results with the winner in bold and opens a played series read-only (U5)", async () => {
		const { user } = await openSchedule();
		await user.click(screen.getByRole("button", { name: "Play day" }));
		await waitFor(() =>
			expect(screen.getByText(/^Matchday 1 of \d+$/)).toBeTruthy(),
		);
		await toSchedule(user);
		// The exhibition seed is random: either team of a Bo1 can win it.
		const [open] = within(cell(7) as HTMLElement).getAllByRole("button", {
			name: /^Open series, .*: \w+ (1 to 0|0 to 1) \w+$/,
		});
		if (!open) throw new Error("no played series");
		const winner = within(open).getByText(/\w+/, { selector: "strong" });
		const label = open.getAttribute("aria-label") ?? "";
		expect(
			label.includes(`${winner.textContent} 1 to 0`) ||
				label.endsWith(`0 to 1 ${winner.textContent}`),
		).toBe(true);

		await user.click(open);
		expect(
			await screen.findByRole("heading", {
				level: 1,
				name: /^\w+ vs \w+$/,
			}),
		).toBeTruthy();
		expect(
			await screen.findByRole("tab", { name: "Full series" }),
		).toBeTruthy();
		expect(screen.getByRole("tab", { name: "Map 1" })).toBeTruthy();
		expect(screen.getByRole("region", { name: "Series MVP" })).toBeTruthy();
		// Read-only: nothing to play again.
		expect(screen.queryByRole("button", { name: /New series/ })).toBeNull();
		await user.click(screen.getByRole("tab", { name: "Map 1" }));
		expect(await screen.findByRole("tabpanel", { name: "Map 1" })).toBeTruthy();
	});

	it("Back returns to the calendar as it was: view, filter and day", async () => {
		const { user } = await openSchedule();
		await user.click(screen.getByRole("button", { name: "Play day" }));
		await waitFor(() =>
			expect(screen.getByText(/^Matchday 1 of \d+$/)).toBeTruthy(),
		);
		await toSchedule(user);
		await user.click(screen.getByRole("combobox", { name: "Team" }));
		await user.click(await screen.findByRole("option", { name: "Forge" }));
		// Today has moved on: choose the day played, then its day view.
		await user.click(cell(7) as HTMLElement);
		await user.click(screen.getByRole("radio", { name: "Day" }));
		const open = await screen.findByRole("button", {
			name: /^Open series, .*Forge/,
		});
		const day = screen.getByRole("heading", { level: 2 }).textContent;
		await user.click(open);
		await screen.findByRole("tab", { name: "Full series" });

		await user.click(screen.getByRole("button", { name: "Back" }));
		await screen.findByRole("button", { name: /^Open series, .*Forge/ });
		expect(
			(screen.getByRole("radio", { name: "Day" }) as HTMLInputElement).checked,
		).toBe(true);
		expect(
			screen.getByRole("combobox", { name: "Team" }).textContent,
		).toContain("Forge");
		expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(day);
	});

	it("switching tabs keeps both the stage and the calendar's view and day", async () => {
		const { user } = await openSchedule();
		await user.click(
			await screen.findByRole("button", { name: "Open Rift League" }),
		);
		await user.click(
			await screen.findByRole(
				"combobox",
				{ name: "Stage" },
				{ timeout: 30_000 },
			),
		);
		await user.click(await screen.findByRole("option", { name: "Playoffs" }));
		await user.click(screen.getByRole("radio", { name: "Schedule" }));
		await screen.findByRole("grid");
		await user.click(screen.getByRole("radio", { name: "Month" }));
		await user.click(screen.getByRole("button", { name: "Next" }));
		const month = screen.getByRole("heading", { level: 2 }).textContent;

		await user.click(screen.getByRole("radio", { name: "Standings" }));
		expect(
			(await screen.findByRole("combobox", { name: "Stage" })).textContent,
		).toContain("Playoffs");
		await user.click(screen.getByRole("radio", { name: "Schedule" }));
		await screen.findByRole("grid");
		expect(
			(screen.getByRole("radio", { name: "Month" }) as HTMLInputElement)
				.checked,
		).toBe(true);
		expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(month);
	});

	it("the Sandbox calendar shows every competition of the season", async () => {
		await renderWithCore(
			<RouterProvider router={createAppRouter("/sandbox/calendario")} />,
			hostCore(),
		);
		expect(
			await screen.findByRole("heading", { level: 1, name: "Calendar" }),
		).toBeTruthy();
		await screen.findByRole("grid", undefined, { timeout: 30_000 });
		expect(
			screen.getByRole("combobox", { name: "Competition" }).textContent,
		).toContain("All competitions");
		expect(
			within(cell(7) as HTMLElement).getAllByText("Rift League").length,
		).toBeGreaterThan(0);
	});

	it("#1302: a series played with another version still shows its result, its MVP and why its maps cannot be replayed", async () => {
		// After an update an AI series cannot be played again from its seed
		// (plan 13, D4): the core answers its maps with `replay-unavailable`.
		const host = createCoreHost();
		const receive: typeof host.receive = (message) => {
			const { id, body } = message as { id: number; body?: unknown };
			const query = typeof body === "string" ? JSON.parse(body) : null;
			return query?.kind === "season.matchView"
				? {
						id,
						result: {
							ok: false,
							error: {
								code: "replay-unavailable",
								params: { series: query.params.series },
							},
						},
					}
				: host.receive(message);
		};
		const { user } = await openSchedule(hostCore(undefined, { receive }));
		await user.click(screen.getByRole("button", { name: "Play day" }));
		await waitFor(() =>
			expect(screen.getByText(/^Matchday 1 of \d+$/)).toBeTruthy(),
		);
		await toSchedule(user);
		const [open] = within(cell(7) as HTMLElement).getAllByRole("button", {
			name: /^Open series, .*: \w+ (1 to 0|0 to 1) \w+$/,
		});
		if (!open) throw new Error("no played series");
		const winner =
			within(open).getByText(/\w+/, { selector: "strong" }).textContent ?? "";
		await user.click(open);
		expect(
			await screen.findByRole("heading", { level: 1, name: /^\w+ vs \w+$/ }),
		).toBeTruthy();
		expect(
			await screen.findByText(
				"This series cannot be replayed because it was played with another version of the game. Its result and stats are kept.",
			),
		).toBeTruthy();
		const result = screen.getByRole("region", { name: "Series winner" });
		expect(
			within(result).getByRole("heading", { name: `Victory for ${winner}` }),
		).toBeTruthy();
		expect(screen.getByRole("region", { name: "Series MVP" })).toBeTruthy();
	});

	it("#1302: a map that fails outside the core says so instead of breaking the screen", async () => {
		const api = hostCore();
		const query = api.query.getMockImplementation();
		if (!query) throw new Error("no query");
		api.query.mockImplementation(async (request) =>
			request.kind === "season.matchView"
				? Promise.reject(new Error("requires the main frame"))
				: query(request),
		);
		const { user } = await openSchedule(api);
		await user.click(screen.getByRole("button", { name: "Play day" }));
		await waitFor(() =>
			expect(screen.getByText(/^Matchday 1 of \d+$/)).toBeTruthy(),
		);
		await toSchedule(user);
		const [open] = within(cell(7) as HTMLElement).getAllByRole("button", {
			name: /^Open series, /,
		});
		if (!open) throw new Error("no played series");
		await user.click(open);
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
	});

	/** Opens the first series played on matchday 1, its maps answered by `matchView`. */
	async function openPlayedSeries(
		matchView: (request: unknown) => Promise<unknown>,
	) {
		const api = hostCore();
		const query = api.query.getMockImplementation();
		if (!query) throw new Error("no query");
		api.query.mockImplementation(async (request) =>
			request.kind === "season.matchView"
				? (matchView(request) as ReturnType<typeof query>)
				: query(request),
		);
		const { user } = await openSchedule(api);
		await user.click(screen.getByRole("button", { name: "Play day" }));
		await waitFor(() =>
			expect(screen.getByText(/^Matchday 1 of \d+$/)).toBeTruthy(),
		);
		await toSchedule(user);
		const [open] = within(cell(7) as HTMLElement).getAllByRole("button", {
			name: /^Open series, /,
		});
		if (!open) throw new Error("no played series");
		await user.click(open);
	}

	it("#1747: while its maps load, the series shows its teams and says it is loading", async () => {
		await openPlayedSeries(() => new Promise(() => {}));
		expect(
			await screen.findByRole("heading", { level: 1, name: /^\w+ vs \w+$/ }),
		).toBeTruthy();
		expect(screen.getByRole("status").textContent).toBe("Loading the series…");
	});

	it("#1747: a map the screen cannot read says so instead of a blank page", async () => {
		await openPlayedSeries(async (request) => ({
			ok: true,
			view: {
				game: (request as { params: { game: number } }).params.game,
				facts: [],
				snapshots: [],
			},
		}));
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(
			screen.getByRole("heading", { level: 1, name: /^\w+ vs \w+$/ }),
		).toBeTruthy();
	});

	it("a series that does not exist says so in words", async () => {
		await renderWithCore(
			<RouterProvider router={createAppRouter("/sandbox/serie/nope")} />,
			hostCore(),
		);
		expect(
			await screen.findByText(
				"That series does not exist or has not been played yet.",
				undefined,
				{ timeout: 30_000 },
			),
		).toBeTruthy();
	});
});

describe("stage names (#583)", () => {
	it("each series names its split and stage, not the stage id", async () => {
		const api = hostCore();
		const query = api.query.getMockImplementation() as (
			q: unknown,
		) => Promise<{ ok: boolean; view?: unknown }>;
		api.query.mockImplementation((async (q: { kind: string }) => {
			const result = await query(q);
			if (q.kind === "season.overview" && result.ok) {
				const view = result.view as {
					competitions: { stages: { stage: string }[] }[];
				};
				for (const competition of view.competitions)
					for (const stage of competition.stages)
						Object.assign(stage, {
							name:
								stage.stage === "regular"
									? { split: "winter", stage: "groups" }
									: { stage: "playoffs" },
						});
			}
			return result;
		}) as never);
		const { user } = await openSchedule(api);
		await toSchedule(user);
		await user.click(screen.getByRole("radio", { name: "Day" }));
		const list = await screen.findByRole("list", { name: /./ });
		expect(
			within(list).getAllByText("Winter Split, Groups").length,
		).toBeGreaterThan(0);
		expect(list.textContent).not.toContain("Regular");
		expect(list.textContent).not.toContain("·");
	});
});
