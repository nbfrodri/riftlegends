import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
	defaultSoundSettings,
	effectiveVolume,
	getSoundSettings,
	musicVolume,
	SOUND_STORAGE_KEY,
	setSoundSettings,
} from "../src/renderer/sound/settings";

beforeEach(() => localStorage.clear());
afterEach(() => setSoundSettings(defaultSoundSettings));

describe("sound volume (#472)", () => {
	test("the effective volume is master × effects", () => {
		expect(
			effectiveVolume({
				...defaultSoundSettings,
				master: 50,
				effects: 80,
			}),
		).toBeCloseTo(0.4);
		expect(
			effectiveVolume({
				...defaultSoundSettings,
				master: 100,
				effects: 100,
			}),
		).toBe(1);
	});

	test("muting either volume silences the effects", () => {
		const loud = { ...defaultSoundSettings, master: 100, effects: 100 };
		expect(effectiveVolume({ ...loud, masterMuted: true })).toBe(0);
		expect(effectiveVolume({ ...loud, effectsMuted: true })).toBe(0);
		// Muting the music leaves the effects alone.
		expect(effectiveVolume({ ...loud, musicMuted: true })).toBe(1);
	});

	test("the default is moderate and audible", () => {
		const volume = effectiveVolume(defaultSoundSettings);
		expect(volume).toBeGreaterThan(0.2);
		expect(volume).toBeLessThanOrEqual(0.5);
	});

	test("a change is stored and survives a reload; junk falls back to the default", () => {
		setSoundSettings({
			...defaultSoundSettings,
			master: 30,
			effectsMuted: true,
		});
		expect(JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY) ?? "")).toEqual({
			...defaultSoundSettings,
			master: 30,
			effectsMuted: true,
		});
		expect(getSoundSettings({ reload: true })).toMatchObject({
			master: 30,
			effectsMuted: true,
		});
		localStorage.setItem(SOUND_STORAGE_KEY, '{"master":900,"effects":"x"}');
		expect(getSoundSettings({ reload: true })).toEqual(defaultSoundSettings);
	});
});

describe("music volume and track (#835)", () => {
	test("the music volume is master × music, with its own mute", () => {
		const loud = { ...defaultSoundSettings, master: 100, music: 100 };
		expect(musicVolume({ ...loud, master: 50, music: 60 })).toBeCloseTo(0.3);
		expect(musicVolume(loud)).toBe(1);
		expect(musicVolume({ ...loud, musicMuted: true })).toBe(0);
		// The master mute silences everything, music included.
		expect(musicVolume({ ...loud, masterMuted: true })).toBe(0);
		// Muting the effects leaves the music alone.
		expect(musicVolume({ ...loud, effectsMuted: true })).toBe(1);
	});

	test("by default the music plays every track in random order, softer than the effects", () => {
		expect(defaultSoundSettings.track).toBe("all");
		expect(defaultSoundSettings.musicMuted).toBe(false);
		expect(musicVolume(defaultSoundSettings)).toBeGreaterThan(0);
		expect(musicVolume(defaultSoundSettings)).toBeLessThan(
			effectiveVolume(defaultSoundSettings),
		);
	});

	test("the music volume, its mute and the track are stored and survive a reload", () => {
		setSoundSettings({
			...defaultSoundSettings,
			music: 25,
			musicMuted: true,
			track: "peaceAtLast",
		});
		expect(getSoundSettings({ reload: true })).toMatchObject({
			music: 25,
			musicMuted: true,
			track: "peaceAtLast",
		});
	});

	test("settings stored before the music keep their volumes and get the music defaults", () => {
		localStorage.setItem(
			SOUND_STORAGE_KEY,
			JSON.stringify({
				master: 30,
				effects: 70,
				masterMuted: false,
				effectsMuted: true,
			}),
		);
		expect(getSoundSettings({ reload: true })).toEqual({
			...defaultSoundSettings,
			master: 30,
			effects: 70,
			effectsMuted: true,
		});
	});

	test("an unknown track or a bad music volume falls back to its default alone", () => {
		localStorage.setItem(
			SOUND_STORAGE_KEY,
			JSON.stringify({
				...defaultSoundSettings,
				master: 30,
				music: 101,
				musicMuted: "yes",
				track: "lolLoginTheme",
			}),
		);
		expect(getSoundSettings({ reload: true })).toEqual({
			...defaultSoundSettings,
			master: 30,
		});
	});
});
