import { useState } from "react";
import type { PlayMark } from "./play-marks";

/** What can rest on a mark. */
type Holder = "pointer" | "focus";

const spotOf = (mark: PlayMark) => mark.world.join();

const newestFirst = (a: PlayMark, b: PlayMark) =>
	b.at - a.at || spotOf(a).localeCompare(spotOf(b));

/**
 * The marks to draw (#2142): `plays`, plus the ones under the pointer or the
 * focus, which stay until they leave so their tooltip can be read. A newer
 * play at a held spot waits. Always in the same order, so React never moves
 * the element of a held mark, which would lose the pointer and the focus.
 */
export function useHeldPlays(plays: readonly PlayMark[]) {
	const [held, setHeld] = useState<Partial<Record<Holder, PlayMark>>>({});
	const kept = new Map(
		Object.values(held).map((mark) => [spotOf(mark), mark] as const),
	);
	const free = plays.filter((mark) => !kept.has(spotOf(mark)));
	return {
		marks: [...kept.values(), ...free].sort(newestFirst),
		isHeld: (mark: PlayMark) => kept.has(spotOf(mark)),
		hold: (by: Holder, mark: PlayMark) =>
			setHeld((now) => ({ ...now, [by]: mark })),
		release: (by: Holder) => setHeld(({ [by]: _left, ...rest }) => rest),
	};
}
