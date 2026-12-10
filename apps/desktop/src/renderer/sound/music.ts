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
	addEventListener(type: "ended" | "timeupdate", listener: () => void): void;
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
/** How long the music stays down after the last effect started. */
export const DUCK_HOLD_MS = 700;
/** How long the music takes to come back up after the hold. */
export const DUCK_RELEASE_MS = 600;
/** How long one track takes to fade into the next (#1036). */
export const CROSSFADE_MS = 3000;
/** The step of every volume ramp. */
const TICK_MS = 50;

/** The game's effects duck the music; the button click is too frequent to. */
export const ducksMusic = (id: SoundId): boolean => id !== "click";

/** A track on its media element; `fade` runs from 0 (silent) to CROSSFADE_MS. */
interface Voice {
	media: MusicAudio;
	id: MusicTrackId;
	fade: number;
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

	function gain(voice: Voice): number {
		const fade = Math.sin(((voice.fade / CROSSFADE_MS) * Math.PI) / 2);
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

	function tick(): void {
		if (current) current.fade = Math.min(CROSSFADE_MS, current.fade + TICK_MS);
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
		const fading = outgoing || (current && current.fade < CROSSFADE_MS);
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
			if (media === current?.media && options.volume() > 0)
				switchTo(next(), false);
		});
		media.addEventListener("timeupdate", () => {
			if (media !== current?.media || paused || outgoing) return;
			if (options.choice() !== "all" || !Number.isFinite(media.duration))
				return;
			if (media.duration - media.currentTime <= CROSSFADE_MS / 1000)
				switchTo(next(), true);
		});
		elements.push(media);
		return media;
	}

	/** Plays `id`, fading it in over the current track if that one sounds. */
	function switchTo(id: MusicTrackId, fade: boolean): void {
		const track = MUSIC_TRACKS.find((candidate) => candidate.id === id);
		if (!track) return;
		dropOutgoing();
		const audible = fade && !paused && options.volume() > 0;
		if (current && audible) outgoing = current;
		else current?.media.pause();
		const media = freeElement();
		current = { media, id, fade: outgoing ? 0 : CROSSFADE_MS };
		media.src = options.url(track);
		media.loop = options.choice() !== "all";
		applyVolume();
		resume(media, id);
		if (outgoing) animate();
	}

	/** A random track other than the current one. */
	function next(): MusicTrackId {
		const pool = MUSIC_TRACKS.filter((track) => track.id !== current?.id);
		const index = Math.floor(options.random() * pool.length);
		return (pool[index] ?? pool[0] ?? MUSIC_TRACKS[0]).id;
	}

	return {
		update(): void {
			if (options.volume() <= 0 || !options.focused()) {
				// Silent: a fade in progress ends at once, without a sound.
				dropOutgoing();
				if (current) {
					current.fade = CROSSFADE_MS;
					if (!paused) current.media.pause();
				}
				paused = true;
				return;
			}
			const choice = options.choice();
			if (choice !== "all" && choice !== current?.id) {
				switchTo(choice, true);
				return;
			}
			if (!current) {
				switchTo(next(), false);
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
			}, DUCK_HOLD_MS);
		},
	};
}
