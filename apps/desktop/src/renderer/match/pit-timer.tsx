import type { PitTimers } from "@rift-legends/contracts";

type Pit = keyof PitTimers;

/** When a pit's next objective spawns (#886). */
export function PitTimer<P extends Pit>(_props: {
	pit: P;
	timer: PitTimers[P];
	second: number;
}) {
	return null;
}

/** Both pits' timers, for the map panel (#886). */
export function PitTimerStrip(_props: { pits: PitTimers; second: number }) {
	return null;
}
