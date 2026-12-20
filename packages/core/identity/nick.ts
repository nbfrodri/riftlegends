import { idiv } from "../math/int";
import { int } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import { NICK_HEADS, NICK_TAILS } from "./nick-fragments";

// Generated nicks (plan 16, N1 and N2): a head and a tail of invented
// fragments, 3 to 12 ASCII characters. A nick is never one already taken,
// real ones included, read without case, spaces or symbols.

/** How many nicks the generator can make. */
export const NICK_COUNT = NICK_HEADS.length * NICK_TAILS.length;

/** Random draws before walking the nicks in order from the last one. */
const RANDOM_DRAWS = 32;

/** How two nicks compare: lower case, letters and digits only. */
export const nickKey = (nick: string) =>
	nick.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The `n`th nick of the generator, from 0 to `NICK_COUNT - 1`. */
const nickAt = (n: number) =>
	`${NICK_HEADS[idiv(n, NICK_TAILS.length)]}${NICK_TAILS[n % NICK_TAILS.length]}`;

/**
 * A nick of the stream whose key is not in `taken`. It does not take it: the
 * caller adds it when it keeps the nick. A `RangeError` if every nick is taken.
 */
export function drawNick(rng: Rng, taken: ReadonlySet<string>): string {
	let n = 0;
	for (let draw = 0; draw < RANDOM_DRAWS; draw++) {
		n = int(rng, 0, NICK_COUNT - 1);
		const nick = nickAt(n);
		if (!taken.has(nickKey(nick))) return nick;
	}
	for (let step = 1; step < NICK_COUNT; step++) {
		const nick = nickAt((n + step) % NICK_COUNT);
		if (!taken.has(nickKey(nick))) return nick;
	}
	throw new RangeError("Every generated nick is taken");
}
