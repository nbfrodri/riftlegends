import {
	xoroshiro128plus,
	xoroshiro128plusFromState,
} from "pure-rand/generator/xoroshiro128plus";
import type { RandomGenerator } from "pure-rand/types/RandomGenerator";

/** Four int32 words, in the order of `getState()`. JSON-serializable. */
export type RngState = readonly [number, number, number, number];

/**
 * A mutable `xoroshiro128plus` stream (pure-rand 8.4.2). Changing the
 * algorithm or the library version is a `sim_version` change.
 */
export type Rng = RandomGenerator;

/** `a * b` mod 2^32, exact in doubles. */
const times = (a: number, b: number) =>
	((a & 0xffff) * b + (((a >>> 16) * (b & 0xffff)) << 16)) >>> 0;

/** The finalizer of MurmurHash3: every bit of `hash` moves half of the result's. */
function fmix32(hash: number) {
	let h = hash ^ (hash >>> 16);
	h = times(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = times(h, 0xc2b2ae35);
	return h ^ (h >>> 16);
}

/**
 * The stream of a seed from `deriveSeed`. A derived seed is not a random
 * number by itself: FNV-1a barely mixes its last word, so neighbouring values
 * give linked seeds, and it is this mix that makes their streams independent
 * (#1927). Draw from here, never from the seed. Changing the mix is a
 * `sim_version` change.
 */
export function createRng(seed: number): Rng {
	return xoroshiro128plus(fmix32(seed));
}

export function restoreRng(state: RngState): Rng {
	if (
		state.length !== 4 ||
		!state.every(
			(word) =>
				Number.isInteger(word) && word >= -0x80000000 && word <= 0x7fffffff,
		)
	) {
		throw new RangeError("RNG state must be four int32 words");
	}
	return xoroshiro128plusFromState(state);
}

export function rngState(rng: Rng): RngState {
	return rng.getState() as unknown as RngState;
}
