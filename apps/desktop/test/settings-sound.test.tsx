import { RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import {
	defaultSoundSettings,
	effectiveVolume,
	getSoundSettings,
	musicVolume,
	SOUND_STORAGE_KEY,
	setSoundSettings,
} from "../src/renderer/sound/settings";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

beforeEach(() => {
	localStorage.clear();
	setSoundSettings(defaultSoundSettings);
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderSettings(locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes?tab=sound")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

const stored = () =>
	JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY) ?? "{}");

describe("sound settings (#472)", () => {
	test("each volume has a slider with its value and a mute button", async () => {
		await renderSettings();
		expect(screen.getByRole("heading", { name: "Sound" })).toBeTruthy();
		// #680: no description (it also listed only the draft effects).
		expect(screen.queryByText(/^Draft effects/)).toBeNull();
		const master = screen.getByRole("slider", { name: "Master volume" });
		const effects = screen.getByRole("slider", { name: "Effects volume" });
		expect(master.getAttribute("aria-valuetext")).toBe(
			`${defaultSoundSettings.master}%`,
		);
		expect(effects.getAttribute("aria-valuetext")).toBe(
			`${defaultSoundSettings.effects}%`,
		);
		expect(
			screen
				.getByRole("button", { name: "Mute master volume" })
				.getAttribute("aria-pressed"),
		).toBe("false");
	});

	test("moving a slider stores and applies the volume", async () => {
		await renderSettings();
		const master = screen.getByRole("slider", { name: "Master volume" });
		fireEvent.keyDown(master, { key: "End" });
		await waitFor(() => expect(stored().master).toBe(100));
		expect(getSoundSettings().master).toBe(100);
		const effects = screen.getByRole("slider", { name: "Effects volume" });
		fireEvent.keyDown(effects, { key: "Home" });
		await waitFor(() => expect(stored().effects).toBe(0));
		expect(effectiveVolume(getSoundSettings())).toBe(0);
	});

	test("mute silences without losing the level, and unmute restores it", async () => {
		const user = await renderSettings();
		await user.click(screen.getByRole("button", { name: "Mute effects" }));
		expect(stored()).toMatchObject({
			effectsMuted: true,
			effects: defaultSoundSettings.effects,
		});
		expect(effectiveVolume(getSoundSettings())).toBe(0);
		const unmute = screen.getByRole("button", { name: "Mute effects" });
		expect(unmute.getAttribute("aria-pressed")).toBe("true");
		await user.click(unmute);
		expect(effectiveVolume(getSoundSettings())).toBeGreaterThan(0);
	});

	test("Spanish labels", async () => {
		await renderSettings("es-ES");
		expect(screen.getByRole("heading", { name: "Sonido" })).toBeTruthy();
		expect(
			screen.getByRole("slider", { name: "Volumen general" }),
		).toBeTruthy();
		expect(
			screen.getByRole("slider", { name: "Volumen de efectos" }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Silenciar efectos" }),
		).toBeTruthy();
	});
});

describe("music settings (#835)", () => {
	test("the music has its own slider and mute, between the master and the effects", async () => {
		const user = await renderSettings();
		expect(
			screen.getAllByRole("slider").map((s) => s.getAttribute("aria-label")),
		).toEqual(["Master volume", "Music volume", "Effects volume"]);
		const music = screen.getByRole("slider", { name: "Music volume" });
		expect(music.getAttribute("aria-valuetext")).toBe(
			`${defaultSoundSettings.music}%`,
		);
		fireEvent.keyDown(music, { key: "End" });
		await waitFor(() => expect(stored().music).toBe(100));
		await user.click(screen.getByRole("button", { name: "Mute music" }));
		expect(stored()).toMatchObject({ musicMuted: true, music: 100 });
		expect(musicVolume(getSoundSettings())).toBe(0);
		// The effects keep playing.
		expect(effectiveVolume(getSoundSettings())).toBeGreaterThan(0);
	});

	test("the track selector offers «All (shuffle)» first, then each track by name", async () => {
		const user = await renderSettings();
		const select = screen.getByRole("combobox", { name: "Music" });
		expect(select.textContent).toContain("All (shuffle)");
		await user.click(select);
		expect(
			(await screen.findAllByRole("option")).map((o) => o.textContent),
		).toEqual([
			"All (shuffle)",
			"Synthwave House Loop",
			"Menu Music",
			"Peace At Last (Loop)",
			"Menu Loops (euro)",
			"Space City",
			"Hyperton",
			"Synth Wave",
			"Retroracing Menu (Synthwave)",
		]);
	});

	test("choosing a track stores it with the other settings", async () => {
		const user = await renderSettings();
		await user.click(screen.getByRole("combobox", { name: "Music" }));
		await user.click(
			await screen.findByRole("option", { name: "Peace At Last (Loop)" }),
		);
		await waitFor(() => expect(stored().track).toBe("peaceAtLast"));
		expect(getSoundSettings({ reload: true }).track).toBe("peaceAtLast");
		expect(
			screen.getByRole("combobox", { name: "Music" }).textContent,
		).toContain("Peace At Last (Loop)");
	});

	test("Spanish labels for the music", async () => {
		await renderSettings("es-ES");
		expect(
			screen.getByRole("slider", { name: "Volumen de música" }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Silenciar música" }),
		).toBeTruthy();
		expect(
			screen.getByRole("combobox", { name: "Música" }).textContent,
		).toContain("Todas (aleatorio)");
	});
});
