import { min } from "../../math/int";
import { lazy } from "../../test/lazy";

/**
 * `count` seeds from each block start in parts of `size`, each played on first
 * use, so that a test of its own plays each part.
 */
export const partsOf = <T>(
	count: number,
	size: number,
	play: (from: number, to: number) => T[],
	blocks: readonly number[] = [0],
) =>
	blocks.flatMap((start) =>
		Array.from({ length: count }, (_, i) => start + i)
			.filter((seed) => (seed - start) % size === 0)
			.map((from) => {
				const to = min(start + count, from + size);
				return { from, to, pairs: lazy(() => play(from, to)) };
			}),
	);
