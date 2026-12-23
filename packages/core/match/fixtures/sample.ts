import { lazy } from "../../test/lazy";

/** Games per block: about 0.7 s of an idle machine. */
const BLOCK = 20;

/**
 * `size` seeded games shared by the tests of a file, played in blocks so that
 * no single test pays for them all (#1950): give each of `blocks` a test of its
 * own before the ones that read `all`, which plays any block still missing.
 */
export function gameSample<T>(size: number, play: (seed: number) => T) {
	const blocks = Array.from({ length: size / BLOCK }, (_, block) =>
		lazy(() =>
			Array.from({ length: BLOCK }, (_, i) => play(block * BLOCK + i)),
		),
	);
	return { blocks, all: lazy(() => blocks.flatMap((block) => block())) };
}
