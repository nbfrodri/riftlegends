import { packagedMatchContent } from "@rift-legends/core";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	defaultDraftTimer,
	draftTimer,
} from "../src/renderer/settings/draft-timer";
import {
	defaultFearless,
	fearlessDefault,
} from "../src/renderer/settings/fearless";
import type { CoreCommand } from "../src/shared/bridge";
import { oddsAnswer, oddsRange, renderWithDraftCore } from "./draft-core";

beforeEach(() => {
	draftTimer.set(defaultDraftTimer);
	fearlessDefault.set(defaultFearless);
});
afterEach(cleanup);

const checked = (name: string) =>
	(screen.getByRole("radio", { name }) as HTMLInputElement).checked;

async function pickClub(
	user: ReturnType<typeof userEvent.setup>,
	label: string,
	club: string,
) {
	await user.click(screen.getByRole("combobox", { name: label }));
	await user.click(
		await screen.findByRole("option", { name: new RegExp(`^${club}\\b`) }),
	);
}

describe("series setup (U1)", () => {
	test("offers the two teams, Bo3, fearless hard and the timer off by default", async () => {
		const { api } = await renderWithDraftCore(<DraftScreen />);
		expect(
			await screen.findByRole("heading", { level: 1, name: "Set up series" }),
		).toBeTruthy();
		// The draft screen opens a session of the quick draft (plan 13, E1).
		expect(api.open).toHaveBeenCalledWith("quick");
		expect(screen.getByText("Series win chance")).toBeTruthy();
		expect(screen.queryByText("Club")).toBeNull();
		expect(screen.queryByText(/^Coach of /)).toBeNull();
		expect(
			screen.getByRole("combobox", { name: "My team" }).textContent,
		).toContain("Forge");
		expect(
			screen.getByRole("combobox", { name: "Rival team" }).textContent,
		).toContain("Shoal");
		expect(checked("Bo3")).toBe(true);
		expect(checked("Hard")).toBe(true);
		expect(checked("Off")).toBe(true);
		// #680: no filler that repeats the controls or the next screen.
		for (const text of [
			"Maximum number of games.",
			"Limit to confirm a choice.",
			"A draw decides who chooses first in game 1.",
		])
			expect(screen.queryByText(text)).toBeNull();
		expect(
			screen.getByText("A champion that was played is locked for both teams."),
		).toBeTruthy();
	});

	test("J1: the timer starts as Settings says, and the series can change it for itself", async () => {
		draftTimer.set({ enabled: true, seconds: 45 });
		const user = userEvent.setup();
		const core = await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		expect(checked("On")).toBe(true);
		await user.click(screen.getByRole("radio", { name: "Off" }));
		await user.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("heading", { level: 1, name: "Side and order" });
		expect(
			core.sent.find((c) => c.kind === "series.start")?.payload,
		).toMatchObject({ timer: false });
		// Only this series: the setting stays on.
		expect(draftTimer.get()).toEqual({ enabled: true, seconds: 45 });
	});

	test("J4: fearless starts as Settings says, and the series can change it for itself", async () => {
		fearlessDefault.set("soft");
		const user = userEvent.setup();
		const core = await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		expect(checked("Soft")).toBe(true);
		await user.click(screen.getByRole("radio", { name: "None" }));
		await user.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("heading", { level: 1, name: "Side and order" });
		expect(
			core.sent.find((c) => c.kind === "series.start")?.payload,
		).toMatchObject({ fearless: "off" });
		// Only this series: the setting stays soft.
		expect(fearlessDefault.get()).toBe("soft");
	});

	test("lists the teams ordered by seed and shows each seed in plain words", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />, "en-US", {
			...packagedMatchContent,
			teams: [...packagedMatchContent.teams].reverse(),
		});
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		const mine = screen.getByRole("combobox", { name: "My team" });
		expect(mine.textContent).toContain("Forge");
		expect(screen.getByText("Seed 1")).toBeTruthy();
		expect(screen.getByText("Seed 2")).toBeTruthy();
		await user.click(mine);
		const options = await screen.findAllByRole("option");
		expect(options).toHaveLength(8);
		// The text a reader gets: the team crest before each name is decorative.
		const text = (option: HTMLElement) => {
			const copy = option.cloneNode(true) as HTMLElement;
			for (const hidden of copy.querySelectorAll('[aria-hidden="true"]'))
				hidden.remove();
			return copy.textContent;
		};
		expect(options.map(text)).toEqual(
			packagedMatchContent.teams
				.slice()
				.sort((a, b) => a.seed - b.seed)
				.map((team, i) => `${team.name}Seed ${i + 1}`),
		);
	});

	test("#1494: the open team list frames the chosen team on a dark fill", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await user.click(await screen.findByRole("combobox", { name: "My team" }));
		const chosen = await screen.findByRole("option", { selected: true });
		expect(chosen.classList).toContain("data-selected:border-action");
		expect(chosen.classList).not.toContain("data-selected:bg-action");
	});

	test("shows the rival coach as information, not as a setting", async () => {
		await renderWithDraftCore(<DraftScreen />);
		const coach = await screen.findByRole("complementary", {
			name: "Rival staff",
		});
		expect(within(coach).getByText("Iko Rhane")).toBeTruthy();
		expect(within(coach).getByText("Counterpick")).toBeTruthy();
		expect(within(coach).getByText("2.2 / 5")).toBeTruthy();
		expect(within(coach).queryAllByRole("combobox")).toHaveLength(0);
		expect(within(coach).queryAllByRole("radio")).toHaveLength(0);
	});

	test("never lets the same team be on both sides: choosing the rival's team swaps them", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		await pickClub(user, "My team", "Shoal");
		expect(
			screen.getByRole("combobox", { name: "My team" }).textContent,
		).toContain("Shoal");
		expect(
			screen.getByRole("combobox", { name: "Rival team" }).textContent,
		).toContain("Forge");
		expect(
			within(
				screen.getByRole("complementary", { name: "Rival staff" }),
			).getByText("Marlen Voss"),
		).toBeTruthy();
	});

	test("starts the series with a draw, the chosen rules and the rival on its coach's AI", async () => {
		const user = userEvent.setup();
		const core = await renderWithDraftCore(<DraftScreen />, "en-US", {
			...packagedMatchContent,
			teams: packagedMatchContent.teams.map((team) => ({
				...team,
				seed: team.id === "forge" ? 3 : 8,
			})),
		});
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		await user.click(screen.getByRole("radio", { name: "Bo1" }));
		await user.click(screen.getByRole("radio", { name: "Soft" }));
		await user.click(screen.getByRole("button", { name: "Start series" }));

		expect(
			await screen.findByRole("heading", { level: 1, name: "Side and order" }),
		).toBeTruthy();
		const start = core.sent.find(
			(c) => c.kind === "series.start",
		) as CoreCommand;
		expect(start).toBeDefined();
		expect(start).toMatchObject({
			expectedPosition: 0,
			payload: {
				teams: ["forge", "shoal"],
				seed: expect.any(Number),
				format: "bo1",
				fearless: "soft",
				timer: false,
				ai: [null, "coach"],
			},
		});
		expect(start.payload).not.toHaveProperty("seeds");
		const { pool } = start.payload as { pool: string[] };
		expect(pool.length).toBeGreaterThanOrEqual(40);
	});

	test("starts a Bo5 with hard fearless now that the packaged pool has 70 champions", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { level: 1, name: "Set up series" });
		await user.click(screen.getByRole("radio", { name: "Bo5" }));
		await user.click(screen.getByRole("button", { name: "Start series" }));
		expect(
			await screen.findByRole("heading", { level: 1, name: "Side and order" }),
		).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("is translated to Spanish", async () => {
		await renderWithDraftCore(<DraftScreen />, "es-ES");
		expect(
			await screen.findByRole("heading", {
				level: 1,
				name: "Configurar serie",
			}),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "Empezar serie" })).toBeTruthy();
		expect(checked("Apagado")).toBe(true);
		expect(screen.getByText("Contraelección")).toBeTruthy();
		expect(screen.getByText("Sembrado 1")).toBeTruthy();
	});
});

test("U1: a provisional Bo5 stays out of the live region and closing cancels work", async () => {
	const { api, unmount } = await renderWithDraftCore(<DraftScreen />, "es-ES");
	const bo5 = await screen.findByRole("radio", { name: "Bo5" });
	const original = api.query.getMockImplementation();
	if (!original) throw new Error("Missing test core");
	let provisional = true;
	api.query.mockImplementation(async (query) => {
		if (query.kind !== "odds.view") return original(query);
		return oddsAnswer({
			name: "Ana",
			chance: oddsRange(provisional ? 30 : 45, 70, provisional),
		});
	});
	await userEvent.setup().click(bo5);
	const range = await screen.findByText("30–70 %");
	expect(screen.getByText("Calculando")).toBeTruthy();
	expect(range.closest('[aria-live="polite"]')).toBeNull();
	const live = document.querySelector('[data-odds] [aria-live="polite"]');
	expect(live?.textContent).toBe("");
	const row = live?.closest("[data-odds]");
	expect(row?.getAttribute("aria-busy")).toBe("true");
	provisional = false;
	await screen.findByText("45–70 %");
	expect(live?.textContent).toContain("45");
	expect(row?.getAttribute("aria-busy")).toBe("false");
	const shown = { ignore: "[aria-hidden=true]" };
	expect(screen.getByText("Analista: Ana", shown)).toBeTruthy();
	expect(screen.queryByText("Calculando", shown)).toBeNull();
	unmount();
	expect(api.query).toHaveBeenCalledWith(
		expect.objectContaining({
			kind: "odds.view",
			params: { screen: "cancel" },
		}),
	);
});

test("U1: starting the series keeps the range already read", async () => {
	const { api } = await renderWithDraftCore(<DraftScreen />, "es-ES");
	const bo5 = await screen.findByRole("radio", { name: "Bo5" });
	const original = api.query.getMockImplementation();
	if (!original) throw new Error("Missing test core");
	let started = false;
	let refused = 0;
	api.query.mockImplementation(async (query) => {
		if (query.kind !== "odds.view") return original(query);
		if (started) {
			refused++;
			return {
				ok: false as const,
				error: { code: "wrong-action" as const, params: {} },
			};
		}
		return oddsAnswer({ name: "Ana", chance: oddsRange(30, 70, true) });
	});
	await userEvent.setup().click(bo5);
	await screen.findByText("30–70 %");
	started = true;
	await waitFor(() => expect(refused).toBe(1));
	expect(screen.getByText("30–70 %")).toBeTruthy();
	expect(screen.queryByText("Estimación no disponible")).toBeNull();
});
