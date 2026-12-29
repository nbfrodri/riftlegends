// What the market says a player is worth (plan 30, V1 to V5).

import { leagueFinances } from "../content/league-finances";
import { wageOf } from "../market/factors";
import { playerValueAtPeak } from "../market/value";
import { max } from "../math/int";
import { agingIn } from "./aging";
import type { MarketPlayer, MarketState } from "./market-people";
import { recentHonours } from "./recent-honours";

/** The own peak is hidden: a club that names its price must not reveal it. */
const NEUTRAL_PEAK = 0;

/** His age as the season starts, and whether it is estimated. */
export const agingOf = (
	{ career, season }: MarketState,
	player: MarketPlayer,
) => agingIn(career, season.year, player);
export const ageOf = (state: MarketState, player: MarketPlayer) =>
	agingOf(state, player).age;

/** His market value in `league`, in whole dollars, and its parts. */
export function valuationIn(
	state: MarketState,
	player: MarketPlayer,
	league: string,
) {
	const attributes = state.season.content.match.players.find(
		({ id }) => id === player.id,
	)?.attributes;
	if (!attributes) throw new RangeError(`${player.id} has no attributes`);
	return playerValueAtPeak(
		{
			id: player.id,
			role: player.role,
			level: player.level,
			attributes,
			// What his years have left between two points; no screen shows it, and
			// the value itself is only seen as a range (plan 30, R5).
			remainders: state.career.development.get(player.id)?.remainders ?? {},
			age: ageOf(state, player),
			league,
			// The career has no form of its players in its state.
			form: null,
			...recentHonours(state, player.id),
		},
		NEUTRAL_PEAK,
	);
}

export const valueIn = (...player: Parameters<typeof valuationIn>) =>
	valuationIn(...player).value;

/** The yearly salary a market value earns in `league` (plan 30, C3). */
export const fairSalary = (value: number, league: string) =>
	max(leagueFinances(league).minimumSalary, wageOf(value, league));
