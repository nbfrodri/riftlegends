// What the market says a player is worth (plan 30, V1 to V5).

import { leagueFinances } from "../content/league-finances";
import { wageOf } from "../market/factors";
import { playerValueAtPeak } from "../market/value";
import { max } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";
import type { MarketPlayer, MarketState } from "./market-people";

/** The career has no titles nor form of its players in its state. */
export const NO_TITLES = { league: 0, international: 0 };
/** The own peak is hidden: a club that names its price must not reveal it. */
const NEUTRAL_PEAK = 0;

type AgedPlayers = Parameters<typeof roleMedianAges>[0];
/** The medians of a career's players, of the last day they were asked for. */
const knownMedians = new WeakMap<
	AgedPlayers,
	{ readonly today: string; readonly ages: ReturnType<typeof roleMedianAges> }
>();

/** `roleMedianAges`, which reads every player, once per career and year. */
function mediansOf(players: AgedPlayers, today: string) {
	const known = knownMedians.get(players);
	if (known?.today === today) return known.ages;
	const ages = roleMedianAges(players, today);
	knownMedians.set(players, { today, ages });
	return ages;
}

/** His age as the season starts, and whether it is known. */
export function agingOf({ career, season }: MarketState, player: MarketPlayer) {
	const today = `${season.year}-01-15`;
	const medians = mediansOf(career.content.content.players, today);
	return developmentAge(player, today, medians);
}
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
			remainders: {},
			age: ageOf(state, player),
			league,
			form: null,
			titles: NO_TITLES,
		},
		NEUTRAL_PEAK,
	);
}

export const valueIn = (...player: Parameters<typeof valuationIn>) =>
	valuationIn(...player).value;

/** The yearly salary a market value earns in `league` (plan 30, C3). */
export const fairSalary = (value: number, league: string) =>
	max(leagueFinances(league).minimumSalary, wageOf(value, league));
