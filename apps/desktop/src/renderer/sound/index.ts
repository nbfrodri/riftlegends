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

/** Starts the background music and makes it follow the sound settings (#835). */
export function startMusic(): void {
	music.update();
	subscribeSoundSettings(() => music.update());
}
