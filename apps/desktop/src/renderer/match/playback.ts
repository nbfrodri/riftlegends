import { useEffect, useState } from "react";
import type { MatchSpeed } from "../settings/match-speed";

export const clockTime = (seconds: number) =>
	[Math.floor(seconds / 60), seconds % 60]
		.map((n) => String(n).padStart(2, "0"))
		.join(":");

// One game minute in five real seconds, sampled four times per second at all
// speeds. Reduced motion does not skip it (plan 32, decision 5): it only drops
// the animations.
const GAME_SECONDS_PER_MS = 60 / 5000;
const SAMPLE_MS = 250;

/** The second a replay is at, or none if no map is being watched. */
export interface PlaybackClock {
	current: number | undefined;
}

/** Game seconds the clock moves between two samples at `speed`. */
export const gameSecondsPerSample = (speed: MatchSpeed) =>
	SAMPLE_MS * GAME_SECONDS_PER_MS * Number(speed);
/**
 * Plays a game of `duration` seconds from `initial` speed (the series' speed,
 * plan 32); `onSpeed` hears each change so the series can keep it. A `clock`
 * outlives the screen: with a second in it, the game waits there, paused (#2239).
 */
export function usePlayback(
	duration: number,
	initial: MatchSpeed,
	onSpeed: (speed: MatchSpeed) => void,
	clock?: PlaybackClock,
) {
	const [second, seek] = useState(() => clock?.current ?? 0);
	const [paused, pause] = useState(() => clock?.current !== undefined);
	useEffect(() => {
		if (clock) clock.current = second;
	}, [clock, second]);
	const [speed, setSpeed] = useState(initial);
	const ended = second >= duration;
	useEffect(() => {
		if (paused || ended) return;
		const start = performance.now();
		let advanced = 0;
		const interval = window.setInterval(() => {
			const elapsed = Math.floor(
				(performance.now() - start) * GAME_SECONDS_PER_MS * Number(speed),
			);
			const step = elapsed - advanced;
			advanced = elapsed;
			seek((current) => Math.min(duration, current + step));
		}, SAMPLE_MS);
		return () => window.clearInterval(interval);
	}, [duration, paused, speed, ended]);
	return {
		second,
		ended,
		paused,
		pause,
		speed,
		setSpeed: (next: MatchSpeed) => {
			setSpeed(next);
			onSpeed(next);
		},
		skip: () => seek(duration),
	};
}
