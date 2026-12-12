import type { CachedSounds, SoundId } from "../../shared/sounds";
import { createMusicPlayer, ducksMusic } from "./music";
import { createSoundPlayer } from "./player";
import {
	effectiveVolume,
	getSoundSettings,
	musicVolume,
	subscribeSoundSettings,
} from "./settings";

let load: () => Promise<CachedSounds> = async () => ({});

const music = createMusicPlayer({
	createAudio: () => new Audio(),
	// Relative to the page: the bundled files sit next to index.html.
	url: (track) => `music/${track.file}`,
	volume: () => musicVolume(getSoundSettings()),
	choice: () => getSoundSettings().track,
	random: Math.random,
	focused: () => document.hasFocus(),
});

const player = createSoundPlayer({
	createContext: () =>
		typeof AudioContext === "undefined" ? undefined : new AudioContext(),
	load: () => load(),
	volume: () => effectiveVolume(getSoundSettings()),
	focused: () => document.hasFocus(),
	onPlay: (id) => {
		if (ducksMusic(id)) music.duck();
	},
});

/** Decodes the draft sounds once; `cached` reads the official ones from main. */
export function preloadSounds(cached?: () => Promise<CachedSounds>): void {
	if (cached) load = cached;
	void player.preload();
}

export function playSound(id: SoundId): void {
	player.play(id);
}

let musicStarted = false;

/**
 * Starts the background music and makes it follow the sound settings (#835).
 * The main menu calls it each time it shows; only the first one starts it
 * (#1326).
 */
export function startMusic(): void {
	if (musicStarted) return;
	musicStarted = true;
	music.update();
	subscribeSoundSettings(() => music.update());
	// In the background the music pauses, like the effects (user, 02-12).
	window.addEventListener("focus", () => music.update());
	window.addEventListener("blur", () => music.update());
}
