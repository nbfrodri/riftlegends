import type {
	ClubDecision,
	MarketTerms,
	MoneyRange,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import { transferTerms } from "../market/transfer";
import { idiv, max } from "../math/int";
import { clubAppraiser } from "./market-appraisal";
import { clubFinances } from "./market-budget";
import { importsOver } from "./market-imports";
import { isListed } from "./market-listing";
import {
	contractOf,
	leagueOf,
	leagueValuing,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { type Squad, squadsOf } from "./market-squads";
import { type Purse, type Pursuit, purseOf, reasonsOf } from "./market-talks";
import { ageOf, fairSalary, valueIn } from "./market-value";

// What an AI club would offer a player (plan 17, M1; #1619). It knows his value
// as its analyst sees it, in the middle of the range the user would read; the
// exact price and salary come out as they negotiate.

/** The value of each player in each league, worked out once per round. */
export type Values = Map<string, number>;

export interface Appraised extends Pursuit {
	readonly seen: MoneyRange;
	readonly minimumSalary: number;
}

/** How `club` would go for `player` to fill `gap`. */
export function pursuerFor(state: MarketState, squad: Squad, values: Values) {
	const { team: club } = squad;
	const appraise = clubAppraiser(state, club);
	const { minimumSalary } = leagueFinances(leagueOf(state, club));
	return (
		player: MarketPlayer,
		need: Pursuit["need"],
		than: number,
	): Appraised => {
		const league = leagueValuing(state, player, club);
		const key = `${league}/${player.id}`;
		const exact = values.get(key) ?? valueIn(state, player, league);
		values.set(key, exact);
		const seen = appraise(player.id, exact);
		const value = idiv(seen.min + seen.max, 2);
		const { price } = transferTerms(
			(player.team !== null && contractOf(state, player.id)) || null,
			state.season.year,
			value,
		);
		return {
			seen,
			minimumSalary,
			club,
			player,
			need,
			than,
			age: ageOf(state, player),
			salary: max(minimumSalary, fairSalary(value, league)),
			fee: player.team === club ? 0 : (price ?? 0),
			forSale: isListed(state.career, player.id),
			overSlots: importsOver(state, player, club) > 0,
		};
	};
}

/** What `club` can commit to one player with `others` more still to sign. */
export function purseFor(
	state: MarketState,
	club: string,
	others: number,
): Purse | null {
	const finances = clubFinances(state, club);
	return (
		finances &&
		purseOf(limitsLeft(finances), finances, {
			wages: others * finances.rules.minimumSalary,
			players: others,
		})
	);
}

/** Why `club` goes on with an offer of these terms once they have answered. */
export function reasonsFor(
	state: MarketState,
	player: MarketPlayer,
	club: string,
	{ fee, salary, years }: MarketTerms,
): ClubDecision | undefined {
	const squad = squadsOf(state).clubs.get(club);
	const purse = purseFor(state, club, 0);
	if (!squad || !purse) return undefined;
	const starter = squad.starters.get(player.role);
	const pursuit = pursuerFor(state, squad, new Map())(
		player,
		starter ? "weakness" : "vacancy",
		starter?.level ?? squad.level,
	);
	return reasonsOf(state, { ...pursuit, fee }, purse, { salary, years });
}
