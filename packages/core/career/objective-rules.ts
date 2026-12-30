import type { BoardObjective, Competition } from "@rift-legends/contracts";
import { splitsOf } from "../competition/stage-model";
import { ceilDiv, clamp } from "../math/int";

// What a board asks for from the club's place in its league (plan 14, O1). A
// rule only reads that place, the size of the league, the places its formats
// give in the playoffs and the ones it has at the internationals.

type Target = Extract<BoardObjective, { kind: "placement" }>["target"];

/** The league and the place in it, from 1, of the club that a board asks. */
export interface LeaguePlace {
	readonly league: Pick<Competition, "stages" | "slots">;
	readonly place: number;
	readonly size: number;
}

export interface ObjectiveRule {
	/** What it asks of a split whose last stage takes `playoffs` clubs. */
	readonly target: (club: LeaguePlace, playoffs: number) => Target;
	/** The internationals of which it asks for one; none, for nothing. */
	readonly events: (club: LeaguePlace) => string[];
}

const MSI = "msi";
const WORLDS = "worlds";

const slotsTo = ({ league }: LeaguePlace, event: string) =>
	(league.slots ?? [])
		.filter(({ to }) => to === event)
		.reduce((sum, { count }) => sum + count, 0);

/** Whether the club starts in the first `1/share` of its league. */
export const inFirst = (
	share: number,
	{ place, size }: Pick<LeaguePlace, "place" | "size">,
) => (place - 1) * share < size;

/** How far down a top 4 is asked for: the first quarter, but 3 or 4 places. */
const lastForTop4 = (size: number) => clamp(ceilDiv(size, 4), 3, 4);

/**
 * The rule of today (#2236): the first club is asked for the final and for
 * Worlds; those behind it, for a top 4; the rest of the upper half, for a top
 * 6 or the playoffs; the others, for the playoffs while they fit them, else not
 * to finish last. A club is asked for Worlds while its place is one of those
 * its league sends when the season starts, and the last of them for the MSI or
 * Worlds. No target is
 * asked for where nobody could miss it.
 */
export const BY_PLACE: ObjectiveRule = {
	target: (club, playoffs) => {
		const { place, size } = club;
		const upper = inFirst(2, club);
		if (place === 1) return "final";
		if (upper && place <= lastForTop4(size) && size > 4) return "top4";
		if (upper && playoffs >= 6 && size > 6) return "top6";
		return place <= playoffs && playoffs < size ? "playoffs" : "notLast";
	},
	events: (club) => {
		const msi = slotsTo(club, MSI);
		const worlds = slotsTo(club, WORLDS);
		if (club.place > (worlds || msi)) return [];
		if (!worlds) return [MSI];
		const last = club.place === worlds && club.place > 1;
		return last && msi ? [MSI, WORLDS] : [WORLDS];
	},
};

/**
 * The rule before #2236, which a season that started with it keeps: the first
 * quarter is asked for the final and Worlds; the second, for a top 4 and for
 * the MSI or Worlds.
 */
export const BY_QUARTER: ObjectiveRule = {
	target: (club, playoffs) => {
		if (inFirst(4, club)) return "final";
		if (inFirst(2, club)) return "top4";
		return club.place <= playoffs ? "playoffs" : "notLast";
	},
	events: (club) =>
		(inFirst(4, club)
			? [WORLDS]
			: inFirst(2, club)
				? [MSI, WORLDS]
				: []
		).filter((event) => club.league.slots?.some(({ to }) => to === event)),
};

/** The objectives `rule` gives the club at `place` of `league`, by split. */
export function objectivesOf(
	rule: ObjectiveRule,
	club: LeaguePlace & { readonly league: Competition },
): BoardObjective[] {
	const { league } = club;
	const to = rule.events(club);
	return [
		...splitsOf(league).map(
			([split, stages]): BoardObjective => ({
				id: split ? `${league.id}/${split}` : league.id,
				kind: "placement",
				competition: league.id,
				...(split && { split }),
				target: rule.target(club, stages.at(-1)?.play.size ?? 0),
			}),
		),
		...(to.length ? [{ id: "qualify", kind: "qualify" as const, to }] : []),
	];
}

/**
 * What a club plays for, which the players it wants look at: the title, if its
 * board asks for a final or, from the first quarter of its league, a top 4; an
 * international, from the upper half of a league that sends clubs to one.
 */
export function ambitionOf(
	{ league, place, size }: LeaguePlace,
	objectives: readonly BoardObjective[],
) {
	const asks = (target: Target) =>
		objectives.some(
			(goal) => goal.kind === "placement" && goal.target === target,
		);
	const sends = league.slots?.some(({ to }) => to === MSI || to === WORLDS);
	return {
		titleContender:
			asks("final") || (asks("top4") && inFirst(4, { place, size })),
		internationalContender:
			objectives.some(({ kind }) => kind === "qualify") ||
			(sends === true && inFirst(2, { place, size })),
	};
}
