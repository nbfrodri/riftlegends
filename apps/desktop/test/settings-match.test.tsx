import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { pacing } from "../src/renderer/draft/broadcast/pacing";
import { createAppRouter } from "../src/renderer/router";
import {
	AI_PACE_STORAGE_KEY,
	aiPace,
	defaultAiPace,
} from "../src/renderer/settings/ai-pace";
import {
	DRAFT_TIMER_STORAGE_KEY,
	defaultDraftTimer,
	draftTimer,
} from "../src/renderer/settings/draft-timer";
import {
	defaultFearless,
	FEARLESS_STORAGE_KEY,
	fearlessDefault,
} from "../src/renderer/settings/fearless";
import {
	defaultMatchSpeed,
	MATCH_SPEED_STORAGE_KEY,
	matchSpeed,
} from "../src/renderer/settings/match-speed";
import {
	defaultMySeries,
	MY_SERIES_STORAGE_KEY,
	mySeries,
} from "../src/renderer/settings/my-series";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 32, E2 (J1 and J2): the draft timer and its duration in «Partida».

beforeEach(() => {
	localStorage.clear();
	draftTimer.set(defaultDraftTimer);
	fearlessDefault.set(defaultFearless);
	matchSpeed.set(defaultMatchSpeed);
	mySeries.set(defaultMySeries);
	aiPace.set(defaultAiPace);
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderMatchTab(locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes?tab=match")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

const checked = (group: string) =>
	within(screen.getByRole("radiogroup", { name: group }))
		.getAllByRole("radio")
		.find((radio) => (radio as HTMLInputElement).checked)
		?.closest("label")?.textContent;

const stored = () =>
	JSON.parse(localStorage.getItem(DRAFT_TIMER_STORAGE_KEY) ?? "null");

describe("plan 32, E2: draft timer settings", () => {
	test("the Match tab opens with the timer off and 30 s per turn", async () => {
		await renderMatchTab();
		expect(
			screen.getByRole("tab", { name: "Match" }).getAttribute("aria-selected"),
		).toBe("true");
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("heading", { name: "Draft timer" }),
		).toBeTruthy();
		expect(checked("Draft timer")).toBe("Off");
		expect(checked("Time per turn")).toBe("30 s");
		expect(
			within(screen.getByRole("radiogroup", { name: "Time per turn" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["20 s", "30 s", "45 s", "60 s"]);
		expect(pacing.turnMs).toBe(30_000);
	});

	test("J1 and J2: a change is stored and drives the turn length", async () => {
		const user = await renderMatchTab();
		await user.click(screen.getByRole("radio", { name: "On" }));
		await user.click(screen.getByRole("radio", { name: "45 s" }));
		expect(stored()).toEqual({ enabled: true, seconds: 45 });
		expect(draftTimer.get({ reload: true })).toEqual({
			enabled: true,
			seconds: 45,
		});
		expect(pacing.turnMs).toBe(45_000);
	});

	test.each([
		'{"enabled":"yes","seconds":30}',
		'{"enabled":true,"seconds":25}',
		"[]",
		"nonsense",
	])(
		"a stored value that is not valid (%s) falls back to the defaults",
		async (raw) => {
			localStorage.setItem(DRAFT_TIMER_STORAGE_KEY, raw);
			expect(draftTimer.get({ reload: true })).toEqual(defaultDraftTimer);
			await renderMatchTab();
			expect(checked("Draft timer")).toBe("Off");
			expect(checked("Time per turn")).toBe("30 s");
		},
	);

	test("is translated to Spanish", async () => {
		await renderMatchTab("es-ES");
		expect(screen.getByRole("tab", { name: "Partida" })).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "Temporizador del draft" }),
		).toBeTruthy();
		expect(checked("Temporizador del draft")).toBe("Apagado");
		expect(checked("Tiempo por turno")).toBe("30 s");
	});
});

// Plan 32, E4 (J4): the fearless mode each quick draft and tournament starts with.

describe("plan 32, E4: default fearless mode", () => {
	test("the Match tab offers hard, soft and none, with hard by default", async () => {
		await renderMatchTab();
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("heading", { name: "Fearless" }),
		).toBeTruthy();
		expect(checked("Fearless")).toBe("Hard");
		expect(
			within(screen.getByRole("radiogroup", { name: "Fearless" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Hard", "Soft", "None"]);
		expect(
			within(panel).getByText(
				"A champion that was played is locked for both teams.",
			),
		).toBeTruthy();
	});

	test("J4: a change is stored and read back", async () => {
		const user = await renderMatchTab();
		await user.click(screen.getByRole("radio", { name: "Soft" }));
		expect(localStorage.getItem(FEARLESS_STORAGE_KEY)).toBe("soft");
		expect(fearlessDefault.get({ reload: true })).toBe("soft");
		expect(checked("Fearless")).toBe("Soft");
		expect(
			screen.getByText("Each team can play a champion only once per series."),
		).toBeTruthy();
	});

	test.each(["medium", '"hard"x', "[]", "true"])(
		"a stored value that is not valid (%s) falls back to hard",
		async (raw) => {
			localStorage.setItem(FEARLESS_STORAGE_KEY, raw);
			expect(fearlessDefault.get({ reload: true })).toBe("hard");
			await renderMatchTab();
			expect(checked("Fearless")).toBe("Hard");
		},
	);

	test("is translated to Spanish", async () => {
		await renderMatchTab("es-ES");
		expect(screen.getByRole("heading", { name: "Fearless" })).toBeTruthy();
		expect(
			within(screen.getByRole("radiogroup", { name: "Fearless" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Hard", "Soft", "Sin"]);
	});
});

// Plan 32, E3 (J3): the speed each series' games start at.

const speedNames = ["×0.25", "×0.5", "×1", "×4", "×16"];
const speedOf = (group: string) => {
	const radios = within(screen.getByRole("radiogroup", { name: group }));
	return speedNames.filter(
		(name) => (radios.getByRole("radio", { name }) as HTMLInputElement).checked,
	);
};

describe("plan 32, E3: default match speed", () => {
	test("the Match tab offers ×0.25 to ×16, with ×1 by default", async () => {
		await renderMatchTab();
		const panel = screen.getByRole("tabpanel");
		const group = within(panel).getByRole("radiogroup", {
			name: "Match speed",
		});
		expect(
			within(panel).getByRole("heading", { name: "Match speed" }),
		).toBeTruthy();
		const radios = within(group).getAllByRole("radio");
		expect(
			speedNames.map((name) =>
				radios.indexOf(within(group).getByRole("radio", { name })),
			),
		).toEqual([0, 1, 2, 3, 4]);
		expect(speedOf("Match speed")).toEqual(["×1"]);
	});

	test.each(["0.25", "0.5", "16"])(
		"J3: a change to ×%s is stored and read back",
		async (value) => {
			const user = await renderMatchTab();
			await user.click(screen.getByRole("radio", { name: `×${value}` }));
			expect(localStorage.getItem(MATCH_SPEED_STORAGE_KEY)).toBe(value);
			expect(matchSpeed.get({ reload: true })).toBe(value);
			expect(speedOf("Match speed")).toEqual([`×${value}`]);
		},
	);

	test.each(["2", "fast", "[4]", '"16"x', "true"])(
		"a stored value that is not valid (%s) falls back to ×1",
		async (raw) => {
			localStorage.setItem(MATCH_SPEED_STORAGE_KEY, raw);
			expect(matchSpeed.get({ reload: true })).toBe("1");
			await renderMatchTab();
			expect(speedOf("Match speed")).toEqual(["×1"]);
		},
	);

	test("is translated to Spanish", async () => {
		await renderMatchTab("es-ES");
		expect(
			screen.getByRole("heading", { name: "Velocidad de la partida" }),
		).toBeTruthy();
		const radio = (name: string) =>
			screen.getByRole("radio", { name }) as HTMLInputElement;
		expect(radio("×1").checked).toBe(true);
		expect(radio("×0,5").checked).toBe(false);
	});
});

// Plan 32, E5 (J5): what the advance does when the user's series comes up.

describe("plan 32, E5: when your series comes up", () => {
	test("the Match tab offers stop and simulate, with stop by default", async () => {
		await renderMatchTab();
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("heading", { name: "When your series comes up" }),
		).toBeTruthy();
		expect(
			within(
				screen.getByRole("radiogroup", { name: "When your series comes up" }),
			)
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Stop", "Simulate"]);
		expect(checked("When your series comes up")).toBe("Stop");
	});

	test("J5: a change is stored and read back", async () => {
		const user = await renderMatchTab();
		await user.click(screen.getByRole("radio", { name: "Simulate" }));
		expect(localStorage.getItem(MY_SERIES_STORAGE_KEY)).toBe("simulate");
		expect(mySeries.get({ reload: true })).toBe("simulate");
		expect(checked("When your series comes up")).toBe("Simulate");
	});

	test.each(["play", '"stop"x', "[]", "true"])(
		"a stored value that is not valid (%s) falls back to stop",
		async (raw) => {
			localStorage.setItem(MY_SERIES_STORAGE_KEY, raw);
			expect(mySeries.get({ reload: true })).toBe("stop");
			await renderMatchTab();
			expect(checked("When your series comes up")).toBe("Stop");
		},
	);

	test("is translated to Spanish", async () => {
		await renderMatchTab("es-ES");
		expect(
			screen.getByRole("heading", { name: "Al llegar tu serie" }),
		).toBeTruthy();
		expect(
			within(screen.getByRole("radiogroup", { name: "Al llegar tu serie" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Parar", "Simular"]);
	});
});

describe("#1010: AI pace", () => {
	test("the Match tab offers realistic and fast, realistic by default", async () => {
		await renderMatchTab();
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("heading", { name: "AI pace" }),
		).toBeTruthy();
		expect(
			within(screen.getByRole("radiogroup", { name: "AI pace" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Realistic", "Fast"]);
		expect(checked("AI pace")).toBe("Realistic");
	});

	test("a change is stored and read back", async () => {
		const user = await renderMatchTab();
		await user.click(screen.getByRole("radio", { name: "Fast" }));
		expect(localStorage.getItem(AI_PACE_STORAGE_KEY)).toBe("fast");
		expect(aiPace.get({ reload: true })).toBe("fast");
		expect(checked("AI pace")).toBe("Fast");
	});

	test.each(["slow", "[]", "true"])(
		"a stored value that is not valid (%s) falls back to realistic",
		(raw) => {
			localStorage.setItem(AI_PACE_STORAGE_KEY, raw);
			expect(aiPace.get({ reload: true })).toBe("realistic");
		},
	);

	test("the end-to-end tests start fast through the query main adds", () => {
		window.history.replaceState(null, "", "?content=fictional&aiPace=fast");
		expect(aiPace.get({ reload: true })).toBe("fast");
	});

	test("is translated to Spanish", async () => {
		await renderMatchTab("es-ES");
		expect(
			within(screen.getByRole("radiogroup", { name: "Ritmo de la IA" }))
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["Realista", "Rápido"]);
	});
});
