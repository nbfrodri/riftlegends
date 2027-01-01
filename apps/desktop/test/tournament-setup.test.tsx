import { loadRealContent } from "@rift-legends/core";
import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createCoreHost } from "../src/core-host/host";
import { CoreProvider } from "../src/renderer/core";
import { gameDate } from "../src/renderer/game-date";
import {
	defaultFearless,
	fearlessDefault,
} from "../src/renderer/settings/fearless";
import { TournamentScreen } from "../src/renderer/tournament/tournament-screen";
import type { CoreApi, CoreCommand } from "../src/shared/bridge";

// U9 (plan 31): the tournament setup against the real core host.

afterEach(() => {
	fearlessDefault.set(defaultFearless);
	cleanup();
	vi.restoreAllMocks();
});

/** The screen alone under a router: the hub it opens navigates. */
const tournamentRouter = () =>
	createRouter({
		routeTree: createRootRoute({ component: () => <TournamentScreen /> }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});

function hostCore() {
	const host = createCoreHost();
	let id = 0;
	const call = (op: "send" | "query", body: unknown) =>
		host.receive({ id: ++id, op, body: JSON.stringify(body) }).result;
	const sent: CoreCommand[] = [];
	const api = {
		open: async (module) =>
			host.receive({ id: ++id, op: "open", module }).result as never,
		send: async (command: CoreCommand) => {
			sent.push(command);
			return call("send", command) as never;
		},
		end: async () => ({ ok: true as const }),
		query: async (query: unknown) => call("query", query) as never,
		subscribe: () => () => {},
	} satisfies CoreApi;
	return { api, sent };
}

async function renderSetup(locale = "en-US", content = "real") {
	window.history.replaceState(
		null,
		"",
		content === "fictional" ? "?content=fictional" : "/",
	);
	vi.spyOn(crypto, "getRandomValues").mockReturnValue(new Uint32Array([1234]));
	const core = hostCore();
	const i18n = await createI18n(locale);
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	render(
		<I18nextProvider i18n={i18n}>
			<QueryClientProvider client={client}>
				<TooltipProvider>
					<CoreProvider api={core.api}>
						<RouterProvider router={tournamentRouter()} />
					</CoreProvider>
				</TooltipProvider>
			</QueryClientProvider>
		</I18nextProvider>,
	);
	return { ...core, user: userEvent.setup() };
}

const nameOf = (id: string) =>
	loadRealContent().match.teams.find((team) => team.id === id)?.name ?? id;
const lck = loadRealContent()
	.match.teams.filter(({ league }) => league === "LCK")
	.sort((a, b) => a.seed - b.seed);

const lcs = loadRealContent()
	.match.teams.filter(({ league }) => league === "LCS")
	.sort((a, b) => a.seed - b.seed);

const radio = (group: string, name: string) =>
	within(screen.getByRole("radiogroup", { name })).getByRole("radio", {
		name: group,
	}) as HTMLInputElement;

async function pick(
	user: ReturnType<typeof userEvent.setup>,
	combobox: string,
	option: string,
) {
	await user.click(screen.getByRole("combobox", { name: combobox }));
	const search = await screen.findByRole("combobox", { name: "Search team" });
	fireEvent.change(search, { target: { value: option } });
	const listbox = await screen.findByRole("listbox");
	await user.click(
		await within(listbox).findByRole("option", {
			name: new RegExp(`^${option.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
		}),
	);
}

const start = () => screen.getByRole("button", { name: "Start tournament" });

describe("U9: tournament setup", () => {
	test("offers the presets and custom, watch only, fearless hard and a seed", async () => {
		await renderSetup();
		expect(
			await screen.findByRole("heading", { level: 1, name: "Tournament" }),
		).toBeTruthy();
		await screen.findByRole("radiogroup", { name: "Format" });
		for (const name of ["First Stand", "MSI", "Worlds", "Custom"])
			expect(radio(name, "Format")).toBeTruthy();
		expect(radio("MSI", "Format").checked).toBe(true);
		expect(radio("Hard", "Fearless").checked).toBe(true);
		expect(
			(await screen.findByRole("combobox", { name: "My team" })).textContent,
		).toContain("Watch only");
		const label = screen.getByRole("heading", { name: "Seed" });
		expect(label.dataset.tooltip).toBe(
			"The same seed with the same decisions replays the tournament.",
		);
		expect(label.tabIndex).toBe(0);
		// #608: a plain text field, without the +/- spin buttons.
		expect(screen.queryByRole("spinbutton")).toBeNull();
		expect(
			(screen.getByRole("textbox", { name: "Seed" }) as HTMLInputElement).value,
		).toBe("1234");
		// #680: no intro nor a note that repeats My team and Watch only.
		expect(screen.queryByText(/^Play a real tournament/)).toBeNull();
		expect(screen.queryByText(/^You play its series/)).toBeNull();
		expect(screen.getByText(/^Real format; each slot/)).toBeTruthy();
	});

	test("the seed takes only digits", async () => {
		const { user } = await renderSetup();
		const seed = (await screen.findByRole("textbox", {
			name: "Seed",
		})) as HTMLInputElement;
		await user.clear(seed);
		await user.type(seed, "4x2");
		expect(seed.value).toBe("42");
	});

	test("MSI fills each slot with the best seed of its league, and a slot can change", async () => {
		const { user, sent } = await renderSetup();
		const slot = await screen.findByRole("combobox", { name: "LCK, place 2" });
		await waitFor(() => expect(slot.textContent).toContain(lck[1]?.name));
		expect(
			screen.getByRole("combobox", { name: "LCK, place 1" }).textContent,
		).toContain(lck[0]?.name);
		const outsider = lck[3];
		if (!outsider) throw new Error("LCK needs four teams");
		await pick(user, "LCK, place 2", outsider.name);
		await pick(user, "My team", outsider.name);
		await user.click(radio("Soft", "Fearless"));
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
		await user.click(start());
		const create = sent.find(({ kind }) => kind === "tournament.create");
		expect(create?.payload).toMatchObject({
			format: { kind: "preset", preset: "msi" },
			seed: 1234,
			fearless: "soft",
			humanTeam: outsider.id,
		});
		// LCK 2 is the second play-in slot, after LEC 2 (First Stand ranking).
		expect((create?.payload as { teams: string[] } | undefined)?.teams[1]).toBe(
			outsider.id,
		);
		expect(
			await screen.findByRole("heading", { level: 1, name: "MSI" }),
		).toBeTruthy();
		expect(screen.getByText(`You play with ${outsider.name}.`)).toBeTruthy();
	});

	test("J4: fearless starts as Settings says, and the tournament can change it for itself", async () => {
		fearlessDefault.set("off");
		const { user, sent } = await renderSetup();
		await screen.findByRole("radiogroup", { name: "Fearless" });
		expect(radio("None", "Fearless").checked).toBe(true);
		await user.click(radio("Hard", "Fearless"));
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
		await user.click(start());
		await screen.findByRole("heading", { level: 1, name: "MSI" });
		expect(
			sent.find(({ kind }) => kind === "tournament.create")?.payload,
		).toMatchObject({ fearless: "hard" });
		// Only this tournament: the setting stays off.
		expect(fearlessDefault.get()).toBe("off");
	});

	test("a team twice is flagged at its slot and blocks the start", async () => {
		const { user } = await renderSetup();
		await screen.findByRole("combobox", { name: "LCS, place 2" });
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
		expect(screen.queryByRole("alert")).toBeNull();
		await pick(user, "LCS, place 2", nameOf(lck[1]?.id ?? ""));
		// #1494: one alert that names the team, tied to the selectors that hold it, framed red.
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe(
			`${nameOf(lck[1]?.id ?? "")}This team is already in the tournament.`,
		);
		const selector = screen.getByRole("combobox", { name: "LCS, place 2" });
		expect(selector.getAttribute("aria-invalid")).toBe("true");
		expect(selector.getAttribute("aria-describedby")).toBe(alert.id);
		expect(start().hasAttribute("disabled")).toBe(true);
		// Fixing the slot clears the alert and the mark.
		await pick(user, "LCS, place 2", nameOf(lcs[1]?.id ?? ""));
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(selector.getAttribute("aria-invalid")).toBeNull();
	});

	test("#1494: the open team list frames the chosen team on a dark fill", async () => {
		const { user } = await renderSetup();
		await user.click(
			await screen.findByRole("combobox", { name: "LCS, place 2" }),
		);
		const chosen = await screen.findByRole("option", { selected: true });
		expect(chosen.classList).toContain("data-selected:border-action");
		expect(chosen.classList).not.toContain("data-selected:bg-action");
	});

	test("the custom editor explains an invalid stage next to it and blocks the start", async () => {
		const { user } = await renderSetup();
		await user.click(await screen.findByRole("radio", { name: "Custom" }));
		// #680: Stage 1 and Stage 2 show themselves; no note repeats them.
		expect(screen.queryByText(/^Up to two stages/)).toBeNull();
		const first = screen.getByRole("group", { name: "Stage 1" });
		await user.click(within(first).getByRole("combobox", { name: "Block" }));
		await user.click(
			await screen.findByRole("option", { name: "Double elimination" }),
		);
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
		await user.click(screen.getByRole("button", { name: "Remove team 8" }));
		await user.click(screen.getByRole("button", { name: "Remove team 7" }));
		expect(
			await within(first).findByText(
				"Double elimination needs 4, 8, 16 or 32 teams.",
			),
		).toBeTruthy();
		expect(start().hasAttribute("disabled")).toBe(true);
		await user.click(screen.getByRole("button", { name: "Add team" }));
		await user.click(screen.getByRole("button", { name: "Add team" }));
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
	});

	test("a second stage takes the best teams of the first and sends both", async () => {
		const { user, sent } = await renderSetup();
		await user.click(await screen.findByRole("radio", { name: "Custom" }));
		const second = screen.getByRole("group", { name: "Stage 2" });
		await user.click(within(second).getByRole("radio", { name: "Double" }));
		await user.click(within(second).getByRole("radio", { name: "Bo5" }));
		await waitFor(() => expect(start().hasAttribute("disabled")).toBe(false));
		await user.click(start());
		await screen.findByRole("heading", { level: 1, name: "Custom tournament" });
		const create = sent.find(({ kind }) => kind === "tournament.create");
		expect(create?.payload).toMatchObject({
			format: {
				kind: "custom",
				stages: [
					{ type: "roundRobin", bestOf: 1 },
					{ type: "doubleElim", size: 4, bestOf: 5 },
				],
			},
		});
		expect(
			(create?.payload as { teams: string[] } | undefined)?.teams,
		).toHaveLength(8);
	});

	test("its dates count from the game date, whatever the system clock says", async () => {
		vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-01") });
		try {
			const { sent, user } = await renderSetup("en-US", "fictional");
			await screen.findByRole("textbox", { name: "Seed" });
			await waitFor(() =>
				expect((start() as HTMLButtonElement).disabled).toBe(false),
			);
			await user.click(start());
			await waitFor(() =>
				expect(sent).toContainEqual(
					expect.objectContaining({
						kind: "tournament.create",
						payload: expect.objectContaining({
							year: Number(gameDate.slice(0, 4)),
						}),
					}),
				),
			);
		} finally {
			vi.useRealTimers();
		}
	});

	test("without real leagues only the custom editor is offered", async () => {
		await renderSetup("es-ES", "fictional");
		expect(
			await screen.findByRole("heading", { level: 1, name: "Torneo" }),
		).toBeTruthy();
		await screen.findByRole("radiogroup", { name: "Formato" });
		expect(radio("Personalizado", "Formato").checked).toBe(true);
		expect(radio("MSI", "Formato").disabled).toBe(true);
		expect(
			(await screen.findByRole("combobox", { name: "Mi equipo" })).textContent,
		).toContain("Solo ver");
	});
});
