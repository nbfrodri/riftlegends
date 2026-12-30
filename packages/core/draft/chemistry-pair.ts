import type { MatchContent, MatchView, Side } from "@rift-legends/contracts";
import { playedPairs } from "../content/content-index";

type Pairs = MatchContent["teams"][number]["chemistry"];
type PerSide<T> = Readonly<Record<Side, T>>;

/** A team's chemistry centres on this value (`teamFactors`). */
const NEUTRAL = 50;
/** The pairs average in a team of one to three: sixths keep it whole. */
const WHOLE = 6;

interface Share {
	readonly side: Side;
	readonly pair: [string, string];
	readonly points: number;
}

/** What each played pair gives its own side, in sixths of a point. */
function shares(
	side: Side,
	chemistry: Pairs,
	five: readonly string[],
): Share[] {
	const pairs = playedPairs(
		chemistry,
		five.map((id) => ({ id })),
	);
	return pairs.map(({ a, b, value }) => ({
		side,
		pair: [a, b],
		points: ((value - NEUTRAL) * WHOLE) / pairs.length,
	}));
}

const sum = (shares: readonly Share[]) =>
	shares.reduce((total, { points }) => total + points, 0);

/**
 * The pair that explains the chemistry cause of a game (#1784): of the side it
 * favours, the best one, or the rival's worst one if that weighs more. The
 * cause is the same margin in every contest, so a game has one pair.
 */
export function chemistryPair(
	chemistry: PerSide<Pairs>,
	lineups: PerSide<readonly string[]>,
): MatchView["chemistry"] {
	const blue = shares("blue", chemistry.blue, lineups.blue);
	const red = shares("red", chemistry.red, lineups.red);
	const total = sum(blue) - sum(red);
	if (total === 0) return undefined;
	const favored = total > 0 ? "blue" : "red";
	/** What a pair does for the side it favours, whoever's it is. */
	const weight = (share: Share) =>
		share.side === favored ? share.points : -share.points;
	const top = [...blue, ...red].reduce((best, share) =>
		weight(share) > weight(best) ? share : best,
	);
	return { favored, side: top.side, pair: top.pair };
}
