import { storedSetting } from "../settings/stored-setting";
import { isMusicChoice, type MusicChoice } from "./music-tracks";

/** Volumes from 0 to 100; a muted volume keeps its level for unmuting. */
export interface SoundSettings {
	master: number;
	effects: number;
	masterMuted: boolean;
	effectsMuted: boolean;
	music: number;
	musicMuted: boolean;
	/** The background music: every track in random order, or one (#835). */
	track: MusicChoice;
}

export const SOUND_STORAGE_KEY = "riftlegends.sound";

/**
 * Moderate by default: effects at 50 % × 80 % = 40 % of full scale, and the
 * music, softer, at 50 % × 60 % = 30 %.
 */
export const defaultSoundSettings: SoundSettings = Object.freeze({
	master: 50,
	effects: 80,
	masterMuted: false,
	effectsMuted: false,
	music: 60,
	musicMuted: false,
	track: "all",
});

const isLevel = (value: unknown): value is number =>
	typeof value === "number" &&
	Number.isInteger(value) &&
	value >= 0 &&
	value <= 100;

/**
 * The effects volumes must all be valid. The music fields came later (#835):
 * each one missing or invalid takes its default and keeps the rest.
 */
function parse(value: unknown): SoundSettings | null {
	if (typeof value !== "object" || value === null) return null;
	const {
		master,
		effects,
		masterMuted,
		effectsMuted,
		music,
		musicMuted,
		track,
	} = value as Record<string, unknown>;
	if (
		!isLevel(master) ||
		!isLevel(effects) ||
		typeof masterMuted !== "boolean" ||
		typeof effectsMuted !== "boolean"
	)
		return null;
	return {
		master,
		effects,
		masterMuted,
		effectsMuted,
		music: isLevel(music) ? music : defaultSoundSettings.music,
		musicMuted:
			typeof musicMuted === "boolean"
				? musicMuted
				: defaultSoundSettings.musicMuted,
		track: isMusicChoice(track) ? track : defaultSoundSettings.track,
	};
}

const sound = storedSetting(SOUND_STORAGE_KEY, parse, defaultSoundSettings);

export const getSoundSettings = sound.get;
export const subscribeSoundSettings = sound.subscribe;

export function setSoundSettings(next: SoundSettings): void {
	sound.set({ ...next });
}

/** The gain of an effect: master × effects, and 0 when either is muted. */
export function effectiveVolume(settings: SoundSettings): number {
	if (settings.masterMuted || settings.effectsMuted) return 0;
	return (settings.master / 100) * (settings.effects / 100);
}

/** The music volume: master × music, and 0 when either is muted. */
export function musicVolume(settings: SoundSettings): number {
	if (settings.masterMuted || settings.musicMuted) return 0;
	return (settings.master / 100) * (settings.music / 100);
}
