import { SOLOQ_REGIONS, type SoloqParams } from "@rift-legends/contracts";
import { idiv } from "../math/int";
import { int } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import { NICK_HEADS, NICK_TAILS } from "./nick-fragments";
import { REGEN_HEADS, REGEN_TAILS, REGEN_WORDS } from "./regen-nick-fragments";

// Generated nicks (plan 16, N1 and N2): a head and a tail of invented
// fragments, 3 to 12 ASCII characters. A nick is never one already taken,
// real ones included, read without case, spaces or symbols.

/** How many nicks the generator can make. */
export const NICK_COUNT = NICK_HEADS.length * NICK_TAILS.length;

/** The tails go in groups with one for each region. */
const REGIONS = SOLOQ_REGIONS.length;
const TAIL_GROUPS = idiv(REGEN_TAILS.length, REGIONS);

/** How many nicks of a word, and of two pieces, the regens of a region share. */
const SHORT_COUNT = idiv(REGEN_WORDS.length, REGIONS);
const PAIR_COUNT = REGEN_HEADS.length * TAIL_GROUPS;
const SHORT_PERCENT = 50;

/** Random draws before walking the nicks in order from the last one. */
const RANDOM_DRAWS = 32;

/** How two nicks compare: lower case, letters and digits only. */
export const nickKey = (nick: string) =>
	nick.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The `n`th nick of the generator, from 0 to `NICK_COUNT - 1`. */
const nickAt = (n: number) =>
	`${NICK_HEADS[idiv(n, NICK_TAILS.length)]}${NICK_TAILS[n % NICK_TAILS.length]}`;

type Region = SoloqParams["region"];

/** The `n`th word of a region: they are dealt in turns. */
const shortNickAt = (region: Region) => (n: number) =>
	REGEN_WORDS[n * REGIONS + SOLOQ_REGIONS.indexOf(region)] as string;

/**
 * The `n`th nick of two pieces of a region. Every region uses every head and
 * every tail, but never the same pair as another.
 */
const pairNickAt = (region: Region) => (n: number) => {
	const head = idiv(n, TAIL_GROUPS);
	const inGroup = (head + SOLOQ_REGIONS.indexOf(region)) % REGIONS;
	return `${REGEN_HEADS[head]}${REGEN_TAILS[(n % TAIL_GROUPS) * REGIONS + inGroup]}`;
};

const listed = (count: number, at: (n: number) => string) =>
	Array.from({ length: count }, (_, n) => at(n));

const MANAGER_NICKS = listed(NICK_COUNT, nickAt);
/** Every nick `drawNick` can give. */
export const allNicks = () => MANAGER_NICKS;

const REGEN_NICKS = new Map(
	SOLOQ_REGIONS.map((region) => {
		const short = listed(SHORT_COUNT, shortNickAt(region));
		const pairs = listed(PAIR_COUNT, pairNickAt(region));
		return [region, { short, pairs, all: [...short, ...pairs] }] as const;
	}),
);
function nicksOf(region: Region) {
	const nicks = REGEN_NICKS.get(region);
	if (!nicks) throw new RangeError(`${region} has no nicks`);
	return nicks;
}
/** Every nick of the regens of a region, before any takes a numeral. */
export const regenNicks = (region: Region) => nicksOf(region).all;

function drawFrom(
	rng: Rng,
	taken: ReadonlySet<string>,
	nicks: readonly string[],
	numeral = "",
): string | undefined {
	const count = nicks.length;
	const at = (n: number) => `${nicks[n]}${numeral}`;
	// Letters and digits only (N1), so its key is its lower case.
	const isFree = (nick: string) => !taken.has(nick.toLowerCase());
	let n = 0;
	for (let draw = 0; draw < RANDOM_DRAWS; draw++) {
		n = int(rng, 0, count - 1);
		const nick = at(n);
		if (isFree(nick)) return nick;
	}
	for (let step = 1; step < count; step++) {
		const nick = at((n + step) % count);
		if (isFree(nick)) return nick;
	}
	return undefined;
}

/**
 * A nick of the stream whose key is not in `taken`. It does not take it: the
 * caller adds it when it keeps the nick. A `RangeError` if every nick is taken.
 */
export function drawNick(rng: Rng, taken: ReadonlySet<string>): string {
	const nick = drawFrom(rng, taken, MANAGER_NICKS);
	if (nick === undefined) throw new RangeError("Every generated nick is taken");
	return nick;
}

/** The last one that leaves every nick, of nine letters at most, within twelve. */
const LAST_NUMERAL = 999;

/**
 * As `drawNick`, among the nicks of the regens of `region`: half of them short,
 * until one kind runs out. A career has no last season: once they are all
 * taken, they come back with a 2, then a 3...
 */
export function drawRegenNick(
	rng: Rng,
	region: Region,
	taken: ReadonlySet<string>,
): string {
	const { short, pairs, all } = nicksOf(region);
	const kinds =
		int(rng, 0, 99) < SHORT_PERCENT ? [short, pairs] : [pairs, short];
	for (const kind of kinds) {
		const nick = drawFrom(rng, taken, kind);
		if (nick !== undefined) return nick;
	}
	for (let numeral = 2; numeral <= LAST_NUMERAL; numeral++) {
		const nick = drawFrom(rng, taken, all, String(numeral));
		if (nick !== undefined) return nick;
	}
	throw new RangeError("Every generated nick is taken");
}
