import { createI18n } from "@rift-legends/i18n";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
	CAREER_ENTRY_DELAY_MS,
	CareerEntryProvider,
	useCareerEntry,
} from "../src/renderer/careers/career-entry";

// #1490, user's decision of 13-12: the loading screen waits 150 ms before it
// shows, so a fast load never flashes it; once shown it has no minimum time.

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

let entry: ReturnType<typeof useCareerEntry>;

function Origin() {
	entry = useCareerEntry();
	const heading = useRef<HTMLHeadingElement>(null);
	return (
		<>
			<button type="button">Abrir</button>
			<h1 ref={heading} tabIndex={-1}>
				Inicio
			</h1>
		</>
	);
}

async function renderEntry() {
	const i18n = await createI18n("es-ES");
	render(
		<I18nextProvider i18n={i18n}>
			<CareerEntryProvider>
				<Origin />
			</CareerEntryProvider>
		</I18nextProvider>,
	);
	const button = screen.getByRole("button", { name: "Abrir" });
	button.focus();
	return {
		button,
		heading: screen.getByRole("heading", { name: "Inicio" }),
	};
}

const loading = () =>
	screen.queryByRole("status", { name: "Cargando la carrera" });
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

test("the delay is 150 ms", () => {
	expect(CAREER_ENTRY_DELAY_MS).toBe(150);
});

test("the screen shows only once the load has taken 150 ms, then takes the focus and makes the app inert", async () => {
	const { button } = await renderEntry();
	act(() => entry.show({ name: "Forge 2026" }));
	advance(CAREER_ENTRY_DELAY_MS - 1);
	expect(loading()).toBeNull();
	expect(document.activeElement === button).toBe(true);
	expect(button.closest("[inert]")).toBeNull();
	advance(1);
	const shown = loading();
	expect(shown).not.toBeNull();
	expect(document.activeElement === shown).toBe(true);
	expect(button.closest("[inert]")).not.toBeNull();
});

test("a load that ends before 150 ms never shows the screen", async () => {
	const { button } = await renderEntry();
	act(() => entry.show({ name: "Forge 2026" }));
	advance(100);
	act(() => entry.hide());
	advance(1000);
	expect(loading()).toBeNull();
	expect(document.activeElement === button).toBe(true);
	expect(button.closest("[inert]")).toBeNull();
});

test("a fast load that reaches the home focuses its heading", async () => {
	const { heading } = await renderEntry();
	act(() => entry.show({}));
	advance(50);
	act(() => entry.hide(heading));
	advance(1000);
	expect(loading()).toBeNull();
	expect(document.activeElement === heading).toBe(true);
});

test("a refusal after the screen showed gives the focus back to what had it", async () => {
	const { button } = await renderEntry();
	act(() => entry.show({}));
	advance(CAREER_ENTRY_DELAY_MS);
	expect(loading()).not.toBeNull();
	act(() => entry.hide());
	expect(loading()).toBeNull();
	expect(button.closest("[inert]")).toBeNull();
	expect(document.activeElement === button).toBe(true);
});

test("what the screen knows can change while it waits, without restarting the delay", async () => {
	await renderEntry();
	act(() => entry.show({}));
	advance(100);
	act(() => entry.show({ name: "Forge 2026" }));
	advance(50);
	expect(loading()?.textContent).toContain("Forge 2026");
});

test.each([
	["2027-06-18", "Temporada 2027"],
	// From November it can be the offseason of the next one (plan 17, W7).
	["2026-11-17", undefined],
])(
	"a career on %s shows its date, and a season only if it is known",
	async (gameDate, season) => {
		await renderEntry();
		act(() => entry.show({ name: "Forge", gameDate }));
		advance(CAREER_ENTRY_DELAY_MS);
		const text = loading()?.textContent ?? "";
		expect(text).toContain(gameDate.slice(0, 4));
		expect(text.match(/Temporada \d{4}/)?.[0]).toBe(season);
	},
);
