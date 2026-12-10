import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	CROSSFADE_MS,
	createMusicPlayer,
	DUCK_ATTACK_MS,
	DUCK_HOLD_MS,
	DUCK_LEVEL,
	DUCK_RELEASE_MS,
	type MusicAudio,
} from "../src/renderer/sound/music";
import {
	MUSIC_TRACKS,
	type MusicChoice,
} from "../src/renderer/sound/music-tracks";

/** Every source set and every start, across all the media elements. */
let loads: string[];
let starts: string[];
/** How many of the next `play()` calls the media elements refuse. */
let refusals: number;

/** A media element that records what it was asked to do. */
function fakeAudio() {
	const listeners = {
		ended: new Set<() => void>(),
		timeupdate: new Set<() => void>(),
		error: new Set<() => void>(),
	};
	let src = "";
	let volume = 1;
	const audio = {
		get src() {
			return src;
		},
		// Like a media element, a new source stops what played.
		set src(value: string) {
			src = value;
			audio.paused = true;
			audio.currentTime = 0;
			loads.push(value);
		},
		loop: false,
		paused: true,
		currentTime: 0,
		duration: 60,
		get volume() {
			return volume;
		},
		set volume(value: number) {
			// A media element throws outside [0, 1].
			if (!(value >= 0 && value <= 1)) throw new RangeError(`${value}`);
			volume = value;
		},
		play: vi.fn(async () => {
			if (refusals > 0) {
				refusals -= 1;
				throw new Error("NotAllowedError");
			}
			if (audio.paused) starts.push(audio.src);
			audio.paused = false;
		}),
		pause: vi.fn(() => {
			audio.paused = true;
		}),
		addEventListener(
			type: "ended" | "timeupdate" | "error",
			listener: () => void,
		) {
			listeners[type].add(listener);
		},
		/** The playback reached `seconds` from the end of the track. */
		near(seconds: number) {
			audio.currentTime = audio.duration - seconds;
			for (const listener of listeners.timeupdate) listener();
		},
		/** The file failed to load or decode: the element stops. */
		fail() {
			audio.paused = true;
			for (const listener of listeners.error) listener();
		},
		/** The track reached its end (only fires without `loop`). */
		end() {
			audio.paused = true;
			audio.currentTime = audio.duration;
			for (const listener of listeners.ended) listener();
		},
	};
	return audio;
}

type FakeAudio = ReturnType<typeof fakeAudio>;

let audios: FakeAudio[];
let level: number;
let choice: MusicChoice;
let random: number;
let focused: boolean;

const url = (id: string) => `music/${id}.ogg`;

function player() {
	return createMusicPlayer({
		createAudio: () => {
			const audio = fakeAudio();
			audios.push(audio);
			return audio as MusicAudio;
		},
		url: (track) => url(track.id),
		volume: () => level,
		choice: () => choice,
		random: () => random,
		focused: () => focused,
	});
}

/** The element playing `id`. */
function element(id: string): FakeAudio {
	const found = audios.find((audio) => audio.src === url(id) && !audio.paused);
	if (!found) throw new Error(`${id} is not playing`);
	return found;
}
const playing = () =>
	audios.filter((audio) => !audio.paused).map((audio) => audio.src);
const first = () => audios[0] as FakeAudio;
/** Lets the `play()` promises settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	loads = [];
	starts = [];
	refusals = 0;
	audios = [];
	level = 0.3;
	choice = "all";
	random = 0;
	focused = true;
	// Only the timers: the end-to-end spy reads the real `performance`.
	vi.useFakeTimers({
		toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
	});
});
afterEach(() => vi.useRealTimers());

const ids = MUSIC_TRACKS.map((track) => track.id);

describe("background music (#835)", () => {
	test("a chosen track loops forever at the music volume", () => {
		choice = "peaceAtLast";
		player().update();
		expect(starts).toEqual([url("peaceAtLast")]);
		expect(first().loop).toBe(true);
		expect(first().volume).toBeCloseTo(0.3);
	});

	test("«All» plays a random track, then a different one when it ends", () => {
		random = 0.99;
		player().update();
		expect(starts).toEqual([url(ids.at(-1) ?? "")]);
		expect(first().loop).toBe(false);
		// Never the same track twice in a row, whatever the draw.
		for (const draw of [0.99, 0, 0.3, 0.6, 0.99]) {
			random = draw;
			const before = starts.at(-1);
			for (const audio of audios) if (audio.src === before) audio.end();
			expect(starts.at(-1)).not.toBe(before);
			// Nothing was left to fade out: the next one is at full volume.
			expect(playing()).toEqual([starts.at(-1)]);
			expect(
				element(ids.find((id) => url(id) === starts.at(-1)) ?? "").volume,
			).toBeCloseTo(0.3);
		}
	});

	test("choosing a track switches to it at once, from its start", () => {
		const music = player();
		music.update();
		choice = "menuLoopsEuro";
		music.update();
		expect(starts.at(-1)).toBe(url("menuLoopsEuro"));
		expect(element("menuLoopsEuro").loop).toBe(true);
		// The same choice again does not restart it.
		music.update();
		vi.runAllTimers();
		music.update();
		expect(loads.filter((load) => load === url("menuLoopsEuro"))).toHaveLength(
			1,
		);
	});

	test("going back to «All» keeps the current track and moves on when it ends", () => {
		choice = "synthwaveHouse";
		const music = player();
		music.update();
		choice = "all";
		music.update();
		expect(loads).toEqual([url("synthwaveHouse")]);
		expect(first().loop).toBe(false);
		first().end();
		expect(starts.at(-1)).not.toBe(url("synthwaveHouse"));
	});

	test("pauses in the background and resumes where it stopped", () => {
		const music = player();
		music.update();
		focused = false;
		music.update();
		expect(first().paused).toBe(true);
		focused = true;
		music.update();
		expect(first().paused).toBe(false);
		expect(loads).toHaveLength(1);
	});

	test("a window opened in the background waits for focus to start", () => {
		focused = false;
		const music = player();
		music.update();
		expect(starts).toEqual([]);
		focused = true;
		music.update();
		expect(starts).toHaveLength(1);
	});

	test("a volume change applies to the playing track without restarting it", () => {
		const music = player();
		music.update();
		level = 0.12;
		music.update();
		expect(first().volume).toBeCloseTo(0.12);
		expect(loads).toHaveLength(1);
	});

	test("muted (volume 0) pauses the music and unmuting resumes the same track", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		level = 0;
		music.update();
		expect(first().paused).toBe(true);
		level = 0.3;
		music.update();
		expect(first().paused).toBe(false);
		expect(loads).toEqual([url("menuMusic")]);
	});

	test("muted from the start, nothing plays", () => {
		level = 0;
		player().update();
		expect(starts).toEqual([]);
	});

	test("a play the media element refuses does not throw", async () => {
		refusals = 1;
		expect(() => player().update()).not.toThrow();
		await settle();
	});

	test("marks each track that really starts playing, for the end-to-end spy", async () => {
		performance.clearMarks("music:peaceAtLast");
		refusals = 1;
		choice = "peaceAtLast";
		const music = player();
		music.update();
		await settle();
		expect(
			performance.getEntriesByName("music:peaceAtLast", "mark"),
		).toHaveLength(0);
		level = 0;
		music.update();
		level = 0.3;
		music.update();
		await settle();
		expect(
			performance.getEntriesByName("music:peaceAtLast", "mark"),
		).toHaveLength(1);
	});
});

describe("same loudness for every track (#1084)", () => {
	// The files are evened out offline to the same loudness (-23 LUFS), so
	// the player gives every track the same gain: the music volume.
	test.each(ids)("%s plays at the music volume", (id) => {
		choice = id;
		player().update();
		expect(element(id).volume).toBeCloseTo(0.3);
	});
});

describe("ducking under the draft effects (#1084)", () => {
	test("goes down within a moment, holds, and comes back gradually", () => {
		const music = player();
		music.update();
		music.duck();
		vi.advanceTimersByTime(DUCK_ATTACK_MS);
		expect(first().volume).toBeCloseTo(0.3 * DUCK_LEVEL);
		vi.advanceTimersByTime(DUCK_HOLD_MS - DUCK_ATTACK_MS - 1);
		// A second effect keeps it down for its own hold.
		music.duck();
		vi.advanceTimersByTime(DUCK_HOLD_MS);
		expect(first().volume).toBeCloseTo(0.3 * DUCK_LEVEL);
		// No jump back: halfway through the release it is in between.
		vi.advanceTimersByTime(DUCK_RELEASE_MS / 2);
		expect(first().volume).toBeGreaterThan(0.3 * DUCK_LEVEL + 0.01);
		expect(first().volume).toBeLessThan(0.3 - 0.01);
		vi.advanceTimersByTime(DUCK_RELEASE_MS);
		expect(first().volume).toBeCloseTo(0.3);
	});

	test("holds for its full time once down", () => {
		const music = player();
		music.update();
		music.duck();
		vi.advanceTimersByTime(DUCK_ATTACK_MS + DUCK_HOLD_MS - 1);
		expect(first().volume).toBeCloseTo(0.3 * DUCK_LEVEL, 5);
		vi.advanceTimersByTime(DUCK_RELEASE_MS + 1);
		expect(first().volume).toBeCloseTo(0.3);
	});

	test("a volume change while ducked stays ducked", () => {
		const music = player();
		music.update();
		music.duck();
		vi.advanceTimersByTime(DUCK_ATTACK_MS);
		level = 0.5;
		music.update();
		expect(first().volume).toBeCloseTo(0.5 * DUCK_LEVEL);
		vi.advanceTimersByTime(DUCK_HOLD_MS + DUCK_RELEASE_MS);
		expect(first().volume).toBeCloseTo(0.5);
	});

	test("ducking before any music, or with the music off, does nothing", () => {
		const music = player();
		expect(() => music.duck()).not.toThrow();
		vi.runAllTimers();
		expect(starts).toEqual([]);
	});
});

describe("crossfade between tracks (#1036)", () => {
	/** Checks the fade at its middle and at its end. */
	function expectCrossfade(from: FakeAudio, to: FakeAudio, full: number) {
		expect(to.volume).toBeCloseTo(0);
		vi.advanceTimersByTime(CROSSFADE_MS / 2);
		expect(from.paused).toBe(false);
		expect(from.volume).toBeGreaterThan(0.01);
		expect(from.volume).toBeLessThan(full - 0.01);
		expect(to.volume).toBeGreaterThan(0.01);
		expect(to.volume).toBeLessThan(full - 0.01);
		vi.advanceTimersByTime(CROSSFADE_MS / 2);
		expect(from.paused).toBe(true);
		expect(to.paused).toBe(false);
		expect(to.volume).toBeCloseTo(full);
	}

	test("in «All», the next track fades in as the current one ends", () => {
		const music = player();
		music.update();
		const current = first();
		current.near(CROSSFADE_MS / 1000 + 1);
		expect(starts).toHaveLength(1);
		current.near(CROSSFADE_MS / 1000);
		expect(starts).toHaveLength(2);
		const next = audios.find((audio) => audio !== current) as FakeAudio;
		expect(next.src).not.toBe(current.src);
		expectCrossfade(current, next, 0.3);
		expect(playing()).toEqual([next.src]);
		// Its own end, later, fades into another one again.
		next.near(CROSSFADE_MS / 1000);
		expect(starts).toHaveLength(3);
		expectCrossfade(next, current, 0.3);
		// The `ended` of a faded-out track does not start another one.
		next.end();
		expect(starts).toHaveLength(3);
	});

	test("a chosen track loops without fading into another", () => {
		choice = "menuMusic";
		player().update();
		first().near(1);
		expect(starts).toHaveLength(1);
	});

	test("a track chosen in Settings fades in over the current one", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		choice = "peaceAtLast";
		music.update();
		expectCrossfade(element("menuMusic"), element("peaceAtLast"), 0.3);
		expect(playing()).toEqual([url("peaceAtLast")]);
	});

	test("choosing again during a fade drops the oldest track at once", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		choice = "peaceAtLast";
		music.update();
		vi.advanceTimersByTime(CROSSFADE_MS / 2);
		choice = "synthwaveHouse";
		music.update();
		expect(playing().sort()).toEqual(
			[url("peaceAtLast"), url("synthwaveHouse")].sort(),
		);
		vi.advanceTimersByTime(CROSSFADE_MS);
		expect(playing()).toEqual([url("synthwaveHouse")]);
		expect(element("synthwaveHouse").volume).toBeCloseTo(0.3);
	});

	test("muted, a change of track has no fade: the new one starts at its volume", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		level = 0;
		music.update();
		choice = "peaceAtLast";
		music.update();
		expect(playing()).toEqual([]);
		level = 0.3;
		music.update();
		expect(playing()).toEqual([url("peaceAtLast")]);
		expect(element("peaceAtLast").volume).toBeCloseTo(0.3);
	});

	test("muting during a fade stops both tracks and unmuting plays only the new one", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		choice = "peaceAtLast";
		music.update();
		vi.advanceTimersByTime(CROSSFADE_MS / 3);
		level = 0;
		music.update();
		expect(playing()).toEqual([]);
		level = 0.3;
		music.update();
		expect(playing()).toEqual([url("peaceAtLast")]);
		expect(element("peaceAtLast").volume).toBeCloseTo(0.3);
	});

	test("the fade follows the music volume and the ducking", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		choice = "peaceAtLast";
		music.update();
		vi.advanceTimersByTime(CROSSFADE_MS / 2);
		const from = element("menuMusic");
		const to = element("peaceAtLast");
		const [fromHalf, toHalf] = [from.volume, to.volume];
		level = 0.15;
		music.update();
		expect(from.volume).toBeCloseTo(fromHalf / 2);
		expect(to.volume).toBeCloseTo(toHalf / 2);
		// Effects keep coming until the fade ends: the music stays ducked.
		for (let elapsed = 0; elapsed < CROSSFADE_MS; elapsed += DUCK_HOLD_MS / 2) {
			music.duck();
			vi.advanceTimersByTime(DUCK_HOLD_MS / 2);
		}
		expect(to.volume).toBeCloseTo(0.15 * DUCK_LEVEL);
		expect(from.paused).toBe(true);
	});

	test("a fade that starts late lasts only the time left in the track", () => {
		const music = player();
		music.update();
		const current = first();
		// The media element reports its time only every ~250 ms.
		current.near(2.75);
		const next = audios.find((audio) => audio !== current) as FakeAudio;
		vi.advanceTimersByTime(2700);
		expect(current.paused).toBe(false);
		vi.advanceTimersByTime(50);
		expect(current.paused).toBe(true);
		expect(next.volume).toBeCloseTo(0.3);
	});

	test("back from the background with 0.2 s left, the fade takes 0.2 s", () => {
		const music = player();
		music.update();
		const current = first();
		focused = false;
		music.update();
		focused = true;
		music.update();
		current.near(0.2);
		// A new track loaded: the fade has started.
		expect(loads).toHaveLength(2);
		vi.advanceTimersByTime(150);
		expect(current.paused).toBe(false);
		vi.advanceTimersByTime(50);
		expect(playing()).toEqual([starts.at(-1)]);
		expect(
			element(ids.find((id) => url(id) === starts.at(-1)) ?? "").volume,
		).toBeCloseTo(0.3);
	});

	test("going to the background mid-fade stops both and resumes only the new one", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		choice = "peaceAtLast";
		music.update();
		vi.advanceTimersByTime(CROSSFADE_MS / 2);
		focused = false;
		music.update();
		expect(playing()).toEqual([]);
		focused = true;
		music.update();
		expect(playing()).toEqual([url("peaceAtLast")]);
		expect(element("peaceAtLast").volume).toBeCloseTo(0.3);
	});

	test("the end of a paused track starts nothing", () => {
		const music = player();
		music.update();
		focused = false;
		music.update();
		first().near(1);
		expect(starts).toHaveLength(1);
		expect(playing()).toEqual([]);
	});
});

describe("a track that fails to load (#1036)", () => {
	test("in «All», the next track plays at once", () => {
		const music = player();
		music.update();
		const broken = starts[0];
		first().fail();
		expect(starts).toHaveLength(2);
		expect(starts[1]).not.toBe(broken);
		expect(playing()).toEqual([starts[1]]);
	});

	test("if every track fails, it stops after trying each one once", () => {
		const music = player();
		music.update();
		for (let tries = 0; tries < ids.length * 2; tries += 1) {
			for (const audio of audios) if (!audio.paused) audio.fail();
		}
		expect(starts).toHaveLength(ids.length);
		expect(playing()).toEqual([]);
	});

	test("a failure of a track that faded out changes nothing", () => {
		const music = player();
		music.update();
		const current = first();
		current.near(1);
		vi.advanceTimersByTime(1000);
		current.fail();
		expect(starts).toHaveLength(2);
		expect(playing()).toEqual([starts[1]]);
	});

	test("muted, a failure plays nothing; unmuting plays another track", () => {
		const music = player();
		music.update();
		const broken = starts[0];
		level = 0;
		music.update();
		first().fail();
		expect(playing()).toEqual([]);
		level = 0.3;
		music.update();
		expect(playing()).toHaveLength(1);
		expect(playing()[0]).not.toBe(broken);
	});

	test("a chosen track that fails stays silent, without playing another", () => {
		choice = "menuMusic";
		const music = player();
		music.update();
		first().fail();
		expect(starts).toEqual([url("menuMusic")]);
		expect(playing()).toEqual([]);
	});
});
