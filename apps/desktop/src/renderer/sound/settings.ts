import { storedSetting } from "../settings/stored-setting";

/** Volumes from 0 to 100; a muted volume keeps its level for unmuting. */
export interface SoundSettings {
	master: number;
	effects: number;
	masterMuted: boolean;
	effectsMuted: boolean;
}

export const SOUND_STORAGE_KEY = "riftlegends.sound";

/** Moderate by default: 50 % × 80 % = 40 % of full scale. */
export const defaultSoundSettings: SoundSettings = Object.freeze({
	master: 50,
	effects: 80,
	masterMuted: false,
	effectsMuted: false,
});

const isLevel = (value: unknown): value is number =>
	typeof value === "number" &&
	Number.isInteger(value) &&
	value >= 0 &&
	value <= 100;

function parse(value: unknown): SoundSettings | null {
	if (typeof value !== "object" || value === null) return null;
	const { master, effects, masterMuted, effectsMuted } = value as Record<
		string,
		unknown
	>;
	return isLevel(master) &&
		isLevel(effects) &&
		typeof masterMuted === "boolean" &&
		typeof effectsMuted === "boolean"
		? { master, effects, masterMuted, effectsMuted }
		: null;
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
