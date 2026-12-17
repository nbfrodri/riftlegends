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
	readonly currentTime: number;
	readonly duration: number;
	play(): Promise<void>;
	pause(): void;
	addEventListener(
		type: "ended" | "timeupdate" | "error",
		listener: () => void,
	): void;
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
export const DUCK_LEVEL = 0.5;
/** How long the music takes to go down when an effect starts. */
export const DUCK_ATTACK_MS = 100;
/** How long the music stays down, once down, after the last effect started. */
export const DUCK_HOLD_MS = 700;
/** How long the music takes to come back up after the hold. */
export const DUCK_RELEASE_MS = 600;
/**
 * How long one track takes to fade into the next (#1036). Near the end of a
 * track the fade takes the time left, if shorter.
 */
export const CROSSFADE_MS = 3000;
/** The step of every volume ramp. */
const TICK_MS = 50;

/** The game's effects duck the music; the button click is too frequent to. */
export const ducksMusic = (id: SoundId): boolean => id !== "click";

/** A track on its media element; `fade` runs from 0 (silent) to `length` ms. */
interface Voice {
	media: MusicAudio;
	id: MusicTrackId;
	fade: number;
	length: number;
}

/**
 * Background music on media elements, which stream the files instead of
 * decoding them whole. A chosen track loops; «All» plays a different random
 * track each time one ends. A change of track, from Settings or near the end
 * of a track in «All», fades the new one in over the old one (#1036). Draft
 * effects duck the music with short ramps, never a jump (#1084). `update`
 * follows the settings and the window: it starts, switches, pauses at
 * volume 0 or in the background and resumes where it stopped.
 */
export function createMusicPlayer(options: MusicOptions) {
	const elements: MusicAudio[] = [];
	let current: Voice | undefined;
	/** The track fading out under `current`. */
	let outgoing: Voice | undefined;
	let paused = true;
	let ducked = false;
	/** The share of the volume the ducking leaves, ramping to its target. */
	let duckGain = 1;
	let duckTimer: ReturnType<typeof setTimeout> | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;
	/** Tracks whose file failed to load: «All» skips them from then on. */
	const failed = new Set<MusicTrackId>();

	function gain(voice: Voice): number {
		const fade = Math.sin(((voice.fade / voice.length) * Math.PI) / 2);
		const value = options.volume() * duckGain * fade;
		return Math.min(1, Math.max(0, value));
	}

	function applyVolume(): void {
		if (current) current.media.volume = gain(current);
		if (outgoing) outgoing.media.volume = gain(outgoing);
	}

	function dropOutgoing(): void {
		outgoing?.media.pause();
		outgoing = undefined;
	}

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	function tick(): void {
		if (current)
			current.fade = Math.min(current.length, current.fade + TICK_MS);
		if (outgoing) {
			outgoing.fade = Math.max(0, outgoing.fade - TICK_MS);
			if (outgoing.fade === 0) dropOutgoing();
		}
		const target = ducked ? DUCK_LEVEL : 1;
		const range = 1 - DUCK_LEVEL;
		duckGain =
			duckGain > target
				? Math.max(target, duckGain - (range * TICK_MS) / DUCK_ATTACK_MS)
				: Math.min(target, duckGain + (range * TICK_MS) / DUCK_RELEASE_MS);
		applyVolume();
		const fading = outgoing || (current && current.fade < current.length);
		if (!fading && duckGain === target) {
			clearInterval(ticker);
			ticker = undefined;
		}
	}

	function animate(): void {
		ticker ??= setInterval(tick, TICK_MS);
	}

	function resume(media: MusicAudio, id: MusicTrackId): void {
		paused = false;
		media.play().then(
			// Lets the end-to-end test see what really played.
			() => performance.mark(`music:${id}`),
			() => undefined,
		);
	}

	/** An element no track is fading out on; at most two exist. */
	function freeElement(): MusicAudio {
		const free = elements.find(
			(media) => media !== outgoing?.media && media !== current?.media,
		);
		if (free) return free;
		const media = options.createAudio();
		media.addEventListener("ended", () => {
			// A faded-out track ending is not the current one's end.
			if (media === current?.media && options.volume() > 0) playNext(0);
		});
		media.addEventListener("timeupdate", () => {
			if (media !== current?.media || paused || outgoing) return;
			if (options.choice() !== "all" || !Number.isFinite(media.duration))
				return;
			// The element reports its time only every ~250 ms, or late after
			// the background: the fade takes the time left.
			const left = Math.round((media.duration - media.currentTime) * 1000);
			if (left <= CROSSFADE_MS) playNext(left);
		});
		media.addEventListener("error", () => {
			// A track fading out is dropped by its fade anyway.
			if (media !== current?.media) return;
			failed.add(current.id);
			// A chosen track stays silent; a muted player moves on when heard.
			if (options.choice() === "all" && !paused && options.volume() > 0)
				playNext(0);
		});
		elements.push(media);
		return media;
	}

	/**
	 * Plays `id`, fading it in over `fadeMs` over the current track if that
	 * one sounds; 0 cuts.
	 */
	function switchTo(id: MusicTrackId, fadeMs: number): void {
		const track = MUSIC_TRACKS.find((candidate) => candidate.id === id);
		if (!track) return;
		dropOutgoing();
		const audible = fadeMs > 0 && !paused && options.volume() > 0;
		if (current && audible) {
			// Fades out from where it is, over the same time.
			current.fade = Math.round((current.fade / current.length) * fadeMs);
			current.length = fadeMs;
			outgoing = current;
		} else current?.media.pause();
		const media = freeElement();
		current = outgoing
			? { media, id, fade: 0, length: fadeMs }
			: { media, id, fade: CROSSFADE_MS, length: CROSSFADE_MS };
		media.src = options.url(track);
		media.loop = options.choice() !== "all";
		applyVolume();
		resume(media, id);
		if (outgoing) animate();
	}

	/**
	 * A random track other than the current one and those that failed to
	 * load; none when every other one failed.
	 */
	function next(): MusicTrackId | undefined {
		const pool = MUSIC_TRACKS.filter(
			(track) => track.id !== current?.id && !failed.has(track.id),
		);
		const index = Math.floor(options.random() * pool.length);
		return (pool[index] ?? pool[0])?.id;
	}

	/** Moves on to the next track in «All»; silence if none can play. */
	function playNext(fadeMs: number): void {
		const id = next();
		if (id) switchTo(id, fadeMs);
		else {
			dropOutgoing();
			current?.media.pause();
			paused = true;
		}
	}

	return {
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		update(): void {
			if (options.volume() <= 0 || !options.focused()) {
				// Silent: a fade in progress ends at once, without a sound.
				dropOutgoing();
				if (current) {
					current.fade = current.length;
					if (!paused) current.media.pause();
				}
				paused = true;
				return;
			}
			const choice = options.choice();
			if (choice !== "all" && choice !== current?.id) {
				switchTo(choice, CROSSFADE_MS);
				return;
			}
			if (!current || (choice === "all" && failed.has(current.id))) {
				playNext(0);
				return;
			}
			current.media.loop = choice !== "all";
			applyVolume();
			if (paused) resume(current.media, current.id);
		},

		duck(): void {
			if (!current || paused) return;
			ducked = true;
			animate();
			clearTimeout(duckTimer);
			duckTimer = setTimeout(() => {
				ducked = false;
				animate();
			}, DUCK_ATTACK_MS + DUCK_HOLD_MS);
		},
	};
}
