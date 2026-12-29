import type { MarketOverview, MoneyRange } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { type ClubFinances, limitsLeft } from "../finance/limits";
import {
	appraiserIn,
	appraiserQuality,
	valueRange,
} from "../market/value-range";
import { emptyPositions } from "../staff/positions";
import type { Career, CareerState } from "./career";
import { roomOf } from "./market-budget";
import { leagueOf, type MarketState } from "./market-people";
import { advisingPositions } from "./staff";
import { dayOf } from "./waiting";

// What the market's views share (plan 17, market screen; #1881): the state
// they read and how the user sees money they must not know exactly.

/** The market as the views read it, also while a day is half played. */
export function viewedMarket({ career }: CareerState): MarketState | null {
	const session = career?.season;
	return career && session?.season
		? { career, season: session.season, day: dayOf(session) }
		: null;
}

/** The market of a user with a club; whoever was sacked has none. */
export function clubMarket(state: CareerState): MarketState | null {
	const market = viewedMarket(state);
	return market?.career.sacked ? null : market;
}

/** The staff who tell the user the values; without a club there is nobody. */
const userPositions = (career: Career) =>
	career.sacked ? emptyPositions() : advisingPositions(career, career.team);

/** The analyst who tells the user the values, if any. */
export const analystOf = ({ career, season }: MarketState) =>
	appraiserIn(userPositions(career), season.content.match.staff ?? []);

/**
 * How the analyst of `team` sees a value (plan 30, R1 to R5): the same range
 * all season for the same person and value, whoever manages the club.
 */
export function clubAppraiser(
	{ career, season }: MarketState,
	team: string,
	positions = advisingPositions(career, team),
) {
	const quality = appraiserQuality(positions, season.content.match.staff ?? []);
	return (person: string, value: number): MoneyRange =>
		valueRange(
			{
				careerSeed: season.seed,
				userTeam: team,
				person,
				year: season.year,
				quality,
			},
			{ value, parts: {} },
		);
}

/** How the user sees it. Without a club there is no analyst. */
export const appraiserOf = (state: MarketState) =>
	clubAppraiser(state, state.career.team, userPositions(state.career));

/** What `club`, the user's, has left, in the form of the views. */
export function limitsView(
	state: MarketState,
	club: ClubFinances,
): MarketOverview["limits"] {
	const rules = leagueFinances(leagueOf(state, state.career.team));
	const { minRosterSize: min, maxRosterSize: max, minimumSalary } = rules;
	const { left, reserved, leagueCap, wageLimit } = roomOf(club, rules);
	const playersIn = (own: ClubFinances) => max - limitsLeft(own).rosterSpots;
	const players = playersIn({ ...club, pending: [] });
	return {
		transfers: left.transfers,
		wages: left.wages,
		leagueWages: leagueCap?.left ?? null,
		wageLimit,
		roster: { players, min, max },
		reserved: { ...reserved, players: playersIn(club) - players },
		minimumSalary,
	};
}
