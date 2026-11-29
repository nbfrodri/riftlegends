import type { ScheduleView } from "@rift-legends/contracts";
import { max } from "../math/int";
import type { Bracket } from "./bracket";

// The round of each series of the calendar (#679), named as the bracket and
// Swiss views name it. The views turn the kind into words.

export type SeriesRound = NonNullable<ScheduleView[number]["round"]>;

/** Matchdays (`round-4-2`), Swiss rounds (`swiss-3-1`) and tiebreakers (`tie-0`). */
export function seriesRound(id: string): SeriesRound | undefined {
	const [prefix, n] = id.split("-");
	if (prefix === "tie") return { kind: "tiebreaker" };
	if (prefix === "round") return { kind: "matchday", n: Number(n) };
	if (prefix === "swiss") return { kind: "swiss", n: Number(n) };
	return undefined;
}

type Match = Bracket["matches"][number];

function roundOf(
	{ side, round: n }: Match,
	upperRounds: number,
	lowerRounds: number,
): SeriesRound {
	if (side === "final") return { kind: "grandFinal" };
	if (side === "reset") return { kind: "reset" };
	if (side === "lower")
		return n === lowerRounds
			? { kind: "lowerFinal" }
			: { kind: "lowerRound", n };
	if (lowerRounds > 0)
		return n === upperRounds
			? { kind: "upperFinal" }
			: { kind: "upperRound", n };
	const fromEnd = upperRounds - n;
	if (fromEnd === 0) return { kind: "final" };
	if (fromEnd === 1) return { kind: "semifinal" };
	if (fromEnd === 2) return { kind: "quarterfinal" };
	return { kind: "round", n };
}

/**
 * The round of every series of a bracket, numbered when its round has several.
 * A stage of a single series («Play-in, round 1, series 1») has none: its stage
 * already names it.
 */
export function bracketRounds(bracket: Bracket): Map<string, SeriesRound> {
	if (bracket.matches.length < 2) return new Map();
	const last = (side: Match["side"]) =>
		bracket.matches.reduce(
			(top, match) => (match.side === side ? max(top, match.round) : top),
			0,
		);
	const upperRounds = last("upper");
	const lowerRounds = last("lower");
	const groups = new Map<string, Match[]>();
	for (const match of bracket.matches) {
		const key = `${match.side}-${match.round}`;
		groups.set(key, [...(groups.get(key) ?? []), match]);
	}
	return new Map(
		bracket.matches.map((match) => {
			const group = groups.get(`${match.side}-${match.round}`) ?? [];
			const round = roundOf(match, upperRounds, lowerRounds);
			return [
				match.id,
				group.length > 1
					? { ...round, index: group.indexOf(match) + 1 }
					: round,
			];
		}),
	);
}
