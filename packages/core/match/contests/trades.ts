import type { Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { max, min } from "../../math";
import { idiv } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { MatchState } from "../state";

const EXCHANGE_CHANCE = 2300;
const AGGRESSION_POINTS = 25;
const POSITIONING_POINTS = 30;
const SCALE = 10_000;

/**
 * Chance per 10,000 that each extra player falls in a fight: more when both
 * teams are aggressive, less when the side that defends is well positioned.
 */
export function exchangeChance(aggression: number, positioning: number) {
	return (
		EXCHANGE_CHANCE +
		aggression * AGGRESSION_POINTS -
		positioning * POSITIONING_POINTS
	);
}

/**
 * The average aggression and positioning of the 270 starters of the real
 * content (72.5 and 72.1): two such teams trade as the pro table says.
 */
const STYLE_CENTRE = 72;
const CENTRE_CHANCE = exchangeChance(2 * STYLE_CENTRE, STYLE_CENTRE);

/**
 * The tilt of the trades, per 10,000, for teams of these styles: the chance
 * that a player falls with their `aggression` (both teams together) and the
 * winner's `positioning`, over that of two teams at the centre, never under
 * zero. It is the same relative change the old trade draw made (plan 45,
 * #1396).
 */
function tradeTilt(aggression: number, positioning: number) {
	// The most passive teams against the best positioned winner put the
	// chance under zero: nobody else falls.
	const chance = max(0, exchangeChance(aggression, positioning));
	return idiv(chance * SCALE, CENTRE_CHANCE);
}

/**
 * The deaths of `winner` in a fight at `second` where the loser lost `lost`
 * (1 to 5): drawn on its own stream from the pro fights from 14:00 with as
 * many lost (`pro-plays.json`, `trades`; even fights included), each extra
 * death weighted by the teams' tilt.
 */
export function winnerDeaths(
	state: MatchState,
	winner: Side,
	lost: number,
	second: number,
): number {
	const { seed, game, blue, red } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.fightTrade,
			second,
		),
	);
	const tilt = tradeTilt(
		blue.aggression + red.aggression,
		state.context[winner].positioning,
	);
	const row = plays.trades[min(lost, 5) - 1] ?? [1];
	let factor = SCALE;
	const weights = row.map((count) => {
		const weight = count * factor;
		factor = idiv(factor * tilt, SCALE);
		return weight;
	});
	return weighted(rng, weights);
}

/**
 * The score of a fight before 14:00, the loser's deaths and the winner's,
 * from the pros' fights of two or more deaths from 2:00 to 14:00 not all in a
 * lane (K20): the early skirmishes are small, and even ones happen. On the
 * stream of the trades.
 */
export function earlyScore(
	state: MatchState,
	second: number,
): { won: number; lost: number } {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.fightTrade,
			second,
		),
	);
	const cells = plays.earlyTrades.flatMap((row, index) =>
		row.map((count, traded) => ({ won: index + 1, lost: traded, count })),
	);
	const cell =
		cells[
			weighted(
				rng,
				cells.map(({ count }) => count),
			)
		];
	return { won: cell?.won ?? 1, lost: cell?.lost ?? 1 };
}
