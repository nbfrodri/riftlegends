import type { Side } from "@rift-legends/contracts";
import proFights from "../../content/real/pro-fights.json";
import plays from "../../content/real/pro-plays.json";
import { max } from "../../math";
import { idiv } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { type MatchState, other } from "../state";

const EXCHANGE_CHANCE = 2300;
const AGGRESSION_POINTS = 25;
const POSITIONING_POINTS = 30;
const SCALE = 10_000;

/**
 * Chance per 10,000 that each extra player of a side falls in a fight: more
 * when both teams are aggressive, less when that side is well positioned.
 */
function exchangeChance(aggression: number, positioning: number) {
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
 * The tilt of a side's deaths in a fight, per 10,000, for teams of these
 * styles: the chance that a player falls with their `aggression` (both teams
 * together) and the side's `positioning`, over that of two teams at the
 * centre, never under zero. It is the same relative change the old trade draw
 * made (plan 45, #1396).
 */
function tradeTilt(aggression: number, positioning: number) {
	// The most passive teams against a side positioned at its best put the
	// chance under zero: nobody else of that side falls.
	const chance = max(0, exchangeChance(aggression, positioning));
	return idiv(chance * SCALE, CENTRE_CHANCE);
}

/** 25:00, where the pros' late fights start (`pro-fights.json`). */
const LATE_FROM = 25 * 60;

/** `tilt` to the power 0 to 5, per 10,000: the weight of each extra death. */
function powers(tilt: number) {
	const out = [SCALE];
	for (let i = 1; i < 6; i++)
		out.push(idiv((out[i - 1] as number) * tilt, SCALE));
	return out;
}

/**
 * The score of a fight from 14:00 at game second `now`, the loser's deaths
 * and the winner's: drawn on the stream of the trades from the pros' fights
 * of two or more deaths of its phase, to 25:00 or after
 * (`pro-fights.json`): the late ones leave more dead and more aces (#1471).
 * Each extra death of a side weighs as its tilt: more with aggressive teams,
 * less with the side well positioned (#1396). The most passive teams, whose
 * tilts are zero, fight the smallest fight: 2–0.
 */
export function phaseScore(
	state: MatchState,
	winner: Side,
	second: number,
	now: number,
): { won: number; lost: number } {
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
	const aggression = blue.aggression + red.aggression;
	const tilt = (side: Side) =>
		powers(tradeTilt(aggression, state.context[side].positioning));
	const [loser, kept] = [tilt(other(winner)), tilt(winner)];
	const table = proFights.scores[now < LATE_FROM ? 0 : 1];
	const cells = table.flatMap((row, index) =>
		row.map((count, traded) => ({
			won: index + 1,
			lost: traded,
			weight: idiv(
				count * (loser[index] as number) * (kept[traded] as number),
				SCALE,
			),
		})),
	);
	const weights = cells.map(({ weight }) => weight);
	if (weights.every((weight) => weight === 0)) return { won: 2, lost: 0 };
	const cell = cells[weighted(rng, weights)];
	return { won: cell?.won ?? 2, lost: cell?.lost ?? 0 };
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
