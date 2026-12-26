import {
	AWARD_KINDS,
	type AwardKind,
	type CareerPlayerCareer,
	ROLES,
} from "@rift-legends/contracts";
import {
	clubOf,
	fiveOf,
	honourOf,
	lostFinalOf,
	type Names,
	personOf,
	yearsBetween,
} from "./from-queries";
import type { Honour, PastClub, PastPerson, PastPlayer } from "./history-view";

// The life of a player (plan 27, #1724), from what the core answers of it.

type Answer = CareerPlayerCareer["years"][number];

interface LifeAward {
	readonly award: AwardKind;
	/** «LCK, Summer Split». */
	readonly name: string;
}

export interface LifeYear {
	readonly year: number;
	readonly real: boolean;
	/** The one he played the most for; `null` in the career, without games. */
	readonly club: PastClub | null;
	readonly place: number | null;
	readonly games: number;
	/** Over 100, like the figures of the card. */
	readonly rating: number | null;
	readonly titles: readonly Honour[];
	readonly lostFinals: readonly Honour[];
	readonly awards: readonly LifeAward[];
	/** With him, by role; empty when nobody is on record. */
	readonly five: readonly PastPlayer[];
	readonly coach: PastPerson | null;
}

/** A club and what it takes of the row of years, from the start of `from`. */
interface Band {
	readonly club: PastClub;
	readonly from: number;
	readonly to: number;
}

const awardOf = (names: Names, award: Answer["awards"][number]): LifeAward => ({
	award: award.award,
	name: honourOf(names, award).name,
});

function lifeYear(
	names: Names,
	player: CareerPlayerCareer["player"],
	entry: Answer,
): LifeYear {
	const { clubs, mates, awards, titles, lostFinals, coach, place } = entry;
	const [club] = clubs;
	const missing = ROLES.filter((role) => !mates.some((m) => m.role === role));
	// With more than one missing, his could be any of them.
	const role = missing.length === 1 ? (missing[0] ?? null) : null;
	const him = { ...player, role, games: null, best: null };
	return {
		year: entry.year,
		real: entry.real,
		club: club ? clubOf(names, club) : null,
		place: place?.from ?? null,
		games: entry.games ?? 0,
		rating: entry.rating === null ? null : Math.round(entry.rating / 10),
		titles: titles.map((title) => honourOf(names, title)),
		lostFinals: lostFinals.map((final) => lostFinalOf(names, final)),
		awards: awards
			.map((award) => awardOf(names, award))
			.sort(
				(a, b) => AWARD_KINDS.indexOf(a.award) - AWARD_KINDS.indexOf(b.award),
			),
		five: mates.length ? fiveOf(missing.length ? [...mates, him] : mates) : [],
		coach: coach && personOf(coach),
	};
}

const emptyYear = (year: number, real: boolean): LifeYear => ({
	year,
	real,
	club: null,
	place: null,
	games: 0,
	rating: null,
	titles: [],
	lostFinals: [],
	awards: [],
	five: [],
	coach: null,
});

/** Those of a year split it in equal parts; each one by its last name. */
function bandsOf(
	names: Names,
	{ spans, years }: Pick<CareerPlayerCareer, "spans" | "years">,
): Band[] {
	const part = (year: number, at: number, end: 0 | 1) => {
		const there = spans.filter(({ from, to }) => from <= year && year <= to);
		const order = spans.slice(0, at).filter((span) => there.includes(span));
		return year + (order.length + end) / there.length;
	};
	const lastName = (span: (typeof spans)[number]) =>
		years
			.filter(({ year }) => span.from <= year && year <= span.to)
			.flatMap(({ clubs }) => clubs.filter(({ club }) => club === span.club))
			.at(-1) ?? span;
	return spans.map((span, at) => ({
		club: clubOf(names, lastName(span)),
		from: part(span.from, at, 0),
		to: part(span.to, at, 1),
	}));
}

export function playerLife(names: Names, career: CareerPlayerCareer) {
	const { firstSeason } = career;
	const known = career.years.map((entry) =>
		lifeYear(names, career.player, entry),
	);
	const years = known.flatMap((entry, at) => [
		...yearsBetween(known[at - 1]?.year, entry.year).map((year) =>
			emptyYear(year, firstSeason === null || year < firstSeason),
		),
		entry,
	]);
	const awards = years.flatMap((year) => year.awards);
	const mvps = awards.filter(({ award }) => award.endsWith("Mvp")).length;
	const played = ({ games, real, club }: LifeYear) =>
		games > 0 || (real && club !== null);
	return {
		years,
		bands: bandsOf(names, career),
		titles: years.flatMap((year) => year.titles),
		mvps,
		allPros: awards.length - mvps,
		totals: career.totals,
		retired: career.retired,
		inCareer: firstSeason !== null,
		/** The one to open: the last one he played. */
		last: (years.filter(played).at(-1) ?? years.at(-1))?.year,
	};
}

export type PlayerLife = ReturnType<typeof playerLife>;
