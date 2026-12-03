import type { SoundId } from "../../shared/sounds";
import {
	MUSIC_TRACKS,
	type MusicChoice,
	type MusicTrack,
	type MusicTrackId,
} from "./music-tracks";

/** The part of an `HTMLAudioElement` the music uses. */
export interface MusicAudio {
	src: string;
	loop: boolean;
	volume: number;
	play(): Promise<void>;
	pause(): void;
	addEventListener(type: "ended", listener: () => void): void;
}

interface MusicOptions {
	createAudio: () => MusicAudio;
	url: (track: MusicTrack) => string;
	/** The effective music volume (master × music, 0 when muted). */
	volume: () => number;
	choice: () => MusicChoice;
	/** A number in [0, 1), for the order of «All». */
	random: () => number;
	/** Whether the window is in front: in the background the music pauses. */
	focused: () => boolean;
}

/** While a draft effect plays, the music drops to this share of its volume. */
export const DUCK_LEVEL = 0.35;
/** How long the music stays down after the last effect started. */
export const DUCK_HOLD_MS = 700;

/** The game's effects duck the music; the button click is too frequent to. */
export const ducksMusic = (id: SoundId): boolean => id !== "click";

/**
 * Background music on one media element, which streams the file instead of
 * decoding it whole. A chosen track loops; «All» plays a different random
 * track each time one ends. `update` follows the settings and the window: it
 * starts, switches, pauses at volume 0 or in the background and resumes where
 * it stopped.
 */
export function createMusicPlayer(options: MusicOptions) {
	let audio: MusicAudio | undefined;
	let current: MusicTrackId | undefined;
	let paused = true;
	let ducked = false;
	let duckTimer: ReturnType<typeof setTimeout> | undefined;

	function applyVolume(): void {
		if (audio) audio.volume = options.volume() * (ducked ? DUCK_LEVEL : 1);
	}

	function resume(media: MusicAudio, id: MusicTrackId): void {
		paused = false;
		media.play().then(
			// Lets the end-to-end test see what really played.
			() => performance.mark(`music:${id}`),
			() => undefined,
		);
	}

	function start(id: MusicTrackId): void {
		const track = MUSIC_TRACKS.find((candidate) => candidate.id === id);
		if (!track) return;
		if (!audio) {
			const media = options.createAudio();
			media.addEventListener("ended", () => {
				if (options.volume() > 0) start(next());
			});
			audio = media;
		}
		current = id;
		audio.src = options.url(track);
		audio.loop = options.choice() !== "all";
		applyVolume();
		resume(audio, id);
	}

	/** A random track other than the current one. */
	function next(): MusicTrackId {
		const pool = MUSIC_TRACKS.filter((track) => track.id !== current);
		const index = Math.floor(options.random() * pool.length);
		return (pool[index] ?? pool[0] ?? MUSIC_TRACKS[0]).id;
	}

	return {
		update(): void {
			if (options.volume() <= 0 || !options.focused()) {
				if (audio && !paused) audio.pause();
				paused = true;
				return;
			}
			const choice = options.choice();
			if (choice !== "all" && choice !== current) {
				start(choice);
				return;
			}
			if (!audio || !current) {
				start(next());
				return;
			}
			audio.loop = choice !== "all";
			applyVolume();
			if (paused) resume(audio, current);
		},

		duck(): void {
			if (!audio || paused) return;
			ducked = true;
			applyVolume();
			clearTimeout(duckTimer);
			duckTimer = setTimeout(() => {
				ducked = false;
				applyVolume();
			}, DUCK_HOLD_MS);
		},
	};
}
