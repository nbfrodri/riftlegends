import { SOLOQ_REGIONS, type SoloqParams } from "@rift-legends/contracts";
import { idiv } from "../math/int";
import { int } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import { NICK_HEADS, NICK_TAILS } from "./nick-fragments";
import { REGEN_HEADS, REGEN_TAILS } from "./regen-nick-fragments";

// Generated nicks (plan 16, N1 and N2): a head and a tail of invented
// fragments, 3 to 12 ASCII characters. A nick is never one already taken,
// real ones included, read without case, spaces or symbols.

/** How many nicks the generator can make. */
export const NICK_COUNT = NICK_HEADS.length * NICK_TAILS.length;

/** The tails go in groups with one for each region. */
const REGIONS = SOLOQ_REGIONS.length;
const TAIL_GROUPS = idiv(REGEN_TAILS.length, REGIONS);

/** How many nicks the regens of each region can have. */
export const REGEN_NICK_COUNT = REGEN_HEADS.length * TAIL_GROUPS;

/** Random draws before walking the nicks in order from the last one. */
const RANDOM_DRAWS = 32;

/** How two nicks compare: lower case, letters and digits only. */
export const nickKey = (nick: string) =>
	nick.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The `n`th nick of the generator, from 0 to `NICK_COUNT - 1`. */
const nickAt = (n: number) =>
	`${NICK_HEADS[idiv(n, NICK_TAILS.length)]}${NICK_TAILS[n % NICK_TAILS.length]}`;

/**
 * The `n`th nick of a region's regens. Every region uses every head and every
 * tail, but never the same pair as another.
 */
const regenNickAt = (region: SoloqParams["region"]) => (n: number) => {
	const head = idiv(n, TAIL_GROUPS);
	const inGroup = (head + SOLOQ_REGIONS.indexOf(region)) % REGIONS;
	return `${REGEN_HEADS[head]}${REGEN_TAILS[(n % TAIL_GROUPS) * REGIONS + inGroup]}`;
};

const listed = (count: number, at: (n: number) => string) =>
	Array.from({ length: count }, (_, n) => at(n));

/** Every nick `drawNick` can give. */
export const allNicks = () => listed(NICK_COUNT, nickAt);
/** Every nick `drawRegenNick` can give in a region. */
export const regenNicks = (region: SoloqParams["region"]) =>
	listed(REGEN_NICK_COUNT, regenNickAt(region));

function drawFrom(
	rng: Rng,
	taken: ReadonlySet<string>,
	count: number,
	at: (n: number) => string,
): string | undefined {
	let n = 0;
	for (let draw = 0; draw < RANDOM_DRAWS; draw++) {
		n = int(rng, 0, count - 1);
		const nick = at(n);
		if (!taken.has(nickKey(nick))) return nick;
	}
	for (let step = 1; step < count; step++) {
		const nick = at((n + step) % count);
		if (!taken.has(nickKey(nick))) return nick;
	}
	return undefined;
}

/**
 * A nick of the stream whose key is not in `taken`. It does not take it: the
 * caller adds it when it keeps the nick. A `RangeError` if every nick is taken.
 */
export function drawNick(rng: Rng, taken: ReadonlySet<string>): string {
	const nick = drawFrom(rng, taken, NICK_COUNT, nickAt);
	if (nick === undefined) throw new RangeError("Every generated nick is taken");
	return nick;
}

const LONGEST_NICK = 12;

/**
 * As `drawNick`, among the nicks of the regens of `region`. A career has no
 * last season: once they are all taken, they come back with a 2, then a 3...
 */
export function drawRegenNick(
	rng: Rng,
	region: SoloqParams["region"],
	taken: ReadonlySet<string>,
): string {
	const nick = drawFrom(rng, taken, REGEN_NICK_COUNT, regenNickAt(region));
	if (nick !== undefined) return nick;
	const nicks = regenNicks(region);
	for (let numeral = 2; ; numeral++) {
		const numbered = nicks
			.map((base) => `${base}${numeral}`)
			.filter(({ length }) => length <= LONGEST_NICK);
		if (!numbered.length) throw new RangeError("Every generated nick is taken");
		const again = drawFrom(
			rng,
			taken,
			numbered.length,
			(n) => numbered[n] as string,
		);
		if (again !== undefined) return again;
	}
}
