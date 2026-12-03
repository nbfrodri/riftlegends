import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	createMusicPlayer,
	DUCK_HOLD_MS,
	DUCK_LEVEL,
	type MusicAudio,
} from "../src/renderer/sound/music";
import {
	MUSIC_TRACKS,
	type MusicChoice,
} from "../src/renderer/sound/music-tracks";

/** A media element that records what it was asked to do. */
function fakeAudio() {
	const ended = new Set<() => void>();
	let src = "";
	const audio = {
		/** Every source set: setting one starts that track from its start. */
		loads: [] as string[],
		get src() {
			return src;
		},
		// Like a media element, a new source stops what played.
		set src(value: string) {
			src = value;
			audio.paused = true;
			audio.loads.push(value);
		},
		loop: false,
		volume: 1,
		paused: true,
		starts: [] as string[],
		play: vi.fn(async () => {
			if (audio.paused) audio.starts.push(audio.src);
			audio.paused = false;
		}),
		pause: vi.fn(() => {
			audio.paused = true;
		}),
		addEventListener(_type: "ended", listener: () => void) {
			ended.add(listener);
		},
		/** The track reached its end (only fires without `loop`). */
		end() {
			audio.paused = true;
			for (const listener of ended) listener();
		},
	};
	return audio;
}

let audio: ReturnType<typeof fakeAudio>;
let volume: number;
let choice: MusicChoice;
let random: number;
let focused: boolean;

const url = (id: string) => `music/${id}.ogg`;

function player() {
	return createMusicPlayer({
		createAudio: () => audio as MusicAudio,
		url: (track) => url(track.id),
		volume: () => volume,
		choice: () => choice,
		random: () => random,
		focused: () => focused,
	});
}

beforeEach(() => {
	audio = fakeAudio();
	volume = 0.3;
	choice = "all";
	random = 0;
	focused = true;
});
afterEach(() => vi.useRealTimers());

const ids = MUSIC_TRACKS.map((track) => track.id);

describe("background music (#835)", () => {
	test("a chosen track loops forever at the music volume", () => {
		choice = "peaceAtLast";
		player().update();
		expect(audio.starts).toEqual([url("peaceAtLast")]);
		expect(audio.loop).toBe(true);
		expect(audio.volume).toBeCloseTo(0.3);
	});

	test("«All» plays a random track, then a different one when it ends", () => {
		random = 0.99;
		const music = player();
		music.update();
		expect(audio.starts).toEqual([url(ids.at(-1) ?? "")]);
		expect(audio.loop).toBe(false);
		random = 0.99;
		audio.end();
		expect(audio.starts).toHaveLength(2);
		expect(audio.starts[1]).not.toBe(audio.starts[0]);
		// Never the same track twice in a row, whatever the draw.
		for (const draw of [0, 0.3, 0.6, 0.99]) {
			random = draw;
			const before = audio.starts.at(-1);
			audio.end();
			expect(audio.starts.at(-1)).not.toBe(before);
		}
	});

	test("choosing a track switches to it at once, from its start", () => {
		const music = player();
		music.update();
		choice = "menuLoopsEuro";
		music.update();
		expect(audio.src).toBe(url("menuLoopsEuro"));
		expect(audio.starts.at(-1)).toBe(url("menuLoopsEuro"));
		expect(audio.loop).toBe(true);
		// The same choice again does not restart it.
		music.update();
		expect(audio.loads.at(-1)).toBe(url("menuLoopsEuro"));
		expect(audio.loads).toHaveLength(2);
	});

	test("going back to «All» keeps the current track and moves on when it ends", () => {
		choice = "synthwaveHouse";
		const music = player();
		music.update();
		choice = "all";
		music.update();
		expect(audio.loads).toEqual([url("synthwaveHouse")]);
		expect(audio.loop).toBe(false);
		audio.end();
		expect(audio.starts.at(-1)).not.toBe(url("synthwaveHouse"));
	});

	test("pauses in the background and resumes where it stopped", () => {
		const music = player();
		music.update();
		focused = false;
		music.update();
		expect(audio.paused).toBe(true);
		focused = true;
		music.update();
		expect(audio.paused).toBe(false);
		expect(audio.loads).toHaveLength(1);
	});

	test("a window opened in the background waits for focus to start", () => {
		focused = false;
		const music = player();
		music.update();
		expect(audio.starts).toEqual([]);
		focused = true;
		music.update();
		expect(audio.starts).toHaveLength(1);
	});

	test("a volume change applies to the playing track without restarting it", () => {
		const music = player();
		music.update();
		volume = 0.12;
		music.update();
		expect(audio.volume).toBeCloseTo(0.12);
		expect(audio.loads).toHaveLength(1);
	});

	test("muted (volume 0) pauses the music and unmuting resumes the same track", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		volume = 0;
		music.update();
		expect(audio.paused).toBe(true);
		volume = 0.3;
		music.update();
		expect(audio.paused).toBe(false);
		expect(audio.loads).toEqual([url("menuMusic")]);
	});

	test("muted from the start, nothing plays", () => {
		volume = 0;
		player().update();
		expect(audio.play).not.toHaveBeenCalled();
	});

	test("ducks while an effect plays and comes back after it", () => {
		vi.useFakeTimers();
		const music = player();
		music.update();
		music.duck();
		expect(audio.volume).toBeCloseTo(0.3 * DUCK_LEVEL);
		vi.advanceTimersByTime(DUCK_HOLD_MS - 1);
		// A second effect keeps it down for its own hold.
		music.duck();
		vi.advanceTimersByTime(DUCK_HOLD_MS - 1);
		expect(audio.volume).toBeCloseTo(0.3 * DUCK_LEVEL);
		vi.advanceTimersByTime(1);
		expect(audio.volume).toBeCloseTo(0.3);
	});

	test("a volume change while ducked stays ducked", () => {
		vi.useFakeTimers();
		const music = player();
		music.update();
		music.duck();
		volume = 0.5;
		music.update();
		expect(audio.volume).toBeCloseTo(0.5 * DUCK_LEVEL);
		vi.advanceTimersByTime(DUCK_HOLD_MS);
		expect(audio.volume).toBeCloseTo(0.5);
	});

	test("ducking before any music, or with the music off, does nothing", () => {
		const music = player();
		expect(() => music.duck()).not.toThrow();
		expect(audio.play).not.toHaveBeenCalled();
	});

	test("a play the media element refuses does not throw", async () => {
		audio.play.mockRejectedValueOnce(new Error("NotAllowedError"));
		expect(() => player().update()).not.toThrow();
		await Promise.resolve();
	});

	test("marks each track that really starts playing, for the end-to-end spy", async () => {
		performance.clearMarks("music:peaceAtLast");
		audio.play.mockRejectedValueOnce(new Error("NotSupportedError"));
		choice = "peaceAtLast";
		const music = player();
		music.update();
		await Promise.resolve();
		expect(
			performance.getEntriesByName("music:peaceAtLast", "mark"),
		).toHaveLength(0);
		volume = 0;
		music.update();
		volume = 0.3;
		music.update();
		await Promise.resolve();
		expect(
			performance.getEntriesByName("music:peaceAtLast", "mark"),
		).toHaveLength(1);
	});
});
