import type { PastResult, Role } from "@rift-legends/contracts";

// What the screens of the career's history show (plan 27), as plain data: real
// years and years of the career alike.

export interface PastClub {
	/** Of the club today, whatever it was called. */
	readonly id: string;
	/** As it was called that year. */
	readonly name: string;
	/** What its crest goes by: its name of that year or its id in the career. */
	readonly team: string;
}
export interface PastPerson {
	readonly id: string;
	readonly name: string;
}
export interface PastPlayer extends PastPerson {
	/** `null` for one of the real years whose role is not on record. */
	readonly role: Role | null;
}

export interface Split {
	/** «Summer Split». */
	readonly name: string;
	/** «Summer», under a crest. */
	readonly short: string;
	/** A tournament of its own by its name, as the «LCK Cup». */
	readonly own?: true;
}

/** One title: that of a split of a league, or of an international. */
export interface Edition {
	/** `null` without splits. */
	readonly split: Split | null;
	readonly champion: PastClub;
	readonly runnerUp: PastClub | null;
	/** Nobody recorded those of the real years. */
	readonly score: readonly [champion: number, runnerUp: number] | null;
}

/** Who won an edition. */
export interface ChampionTeam {
	/** By role; of the real years, only who is still in the game. */
	readonly players: readonly PastPlayer[];
	/** They played some games, though not the final: they won it too. */
	readonly others: readonly (PastPerson & { readonly games: number })[];
	/** They did not play, so they did not win it. */
	readonly substitutes: readonly PastPerson[];
	readonly coach: PastPerson | null;
	/** Ids of the best player of all of it and of its final. */
	readonly mvp: string | null;
	readonly finalMvp: string | null;
}

/** A title or a lost final of someone, with the name it is told by. */
export interface Honour
	extends Readonly<Pick<PastResult, "event" | "tournament">> {
	/** «LCK, Summer Split». */
	readonly name: string;
}

/** How many years the strip shows at once. */
const SHOWN = 10;
/** Of them, before the chosen one. */
const BEFORE = 5;

export function yearsAround({
	first,
	last,
	year,
}: {
	first: number;
	last: number;
	year: number;
}): number[] {
	const from = Math.max(first, Math.min(last - SHOWN + 1, year - BEFORE));
	const until = Math.min(last, from + SHOWN - 1);
	return Array.from({ length: until - from + 1 }, (_, at) => from + at);
}

/** Five with a best one: in the middle and in front of the others. */
const NEAR = [0.9, 1, 1.24, 1, 0.9];

/**
 * The best of the champions: of all of it or, when that one played for another
 * club, of the final.
 */
export const bestChampion = ({
	players,
	mvp,
	finalMvp,
}: Pick<ChampionTeam, "players" | "mvp" | "finalMvp">) =>
	players.find(({ id }) => id === mvp) ??
	players.find(({ id }) => id === finalMvp);

/** The champions from left to right, and how near each one stands. */
export function championsPhoto(champions: ChampionTeam) {
	const { players } = champions;
	const best = bestChampion(champions);
	if (!best || players.length < NEAR.length)
		return players.map((player) => ({ player, near: 1 }));
	const others = players.filter((player) => player !== best);
	return [...others.slice(0, 2), best, ...others.slice(2)].map(
		(player, at) => ({ player, near: NEAR[at] ?? 1 }),
	);
}
