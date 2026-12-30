import { MAX_ROUNDS, type Role } from "@rift-legends/contracts";
import { NEEDS } from "../club-ai/signing";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import { max, min } from "../math/int";
import { answered, termsOf } from "./market-answers";
import { clubFinances } from "./market-budget";
import {
	closeDeal,
	type MarketStep,
	type PlayerNegotiation,
} from "./market-deals";
import { importsOver } from "./market-imports";
import {
	contractFor,
	isUsers,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	playsIn,
} from "./market-people";
import { reasonsFor } from "./market-pursuit";
import { squadsOf } from "./market-squads";
import { madeFact } from "./negotiation";
import { talksIn } from "./talks";

// The last resort of an AI club (plan 17, M2 and W5; #1742): nobody can play a
// day without a position, so whoever is left signs, whatever he would answer,
// the club can pay, its rounds, or whether he already changed club this season.
// `leavesEnough` (market-cover.ts) keeps someone left for every club.

/**
 * Who comes, the first the best: the free ones and, without any, the
 * substitutes of another AI club. Nobody passes the import slots for a level.
 */
function leftFor(state: MarketState, club: string, role: Role) {
	const { clubs, byRole } = squadsOf(state);
	const canCome = (player: MarketPlayer) =>
		player.team === null ||
		(playsIn(state, player) &&
			!isUsers(state.career, player.team) &&
			clubs.get(player.team)?.starters.get(role)?.id !== player.id);
	const isHired = ({ team }: MarketPlayer) => (team === null ? 0 : 1);
	return (byRole.get(role) ?? [])
		.filter(canCome)
		.map((player) => ({ player, over: importsOver(state, player, club) }))
		.sort(
			(a, b) =>
				isHired(a.player) - isHired(b.player) ||
				a.over - b.over ||
				b.player.level - a.player.level ||
				(a.player.id < b.player.id ? -1 : 1),
		)
		.map(({ player }) => player);
}

/**
 * Signs someone for `role`, for a season at the league's minimum wage. If he
 * has a club, it gets his price or as much of it as there is.
 */
export function signLastResort(
	state: MarketState,
	club: string,
	role: Role,
): MarketStep {
	const [player] = leftFor(state, club, role);
	if (!player) return { career: state.career, facts: [] };
	const finances = clubFinances(state, club);
	const { offerId, window, previous } = talksIn(state, club, player.id);
	const offer: PlayerNegotiation = {
		offerId,
		window,
		from: club,
		to: player.team,
		player: player.id,
		kind: player.team === null ? "sign" : "transfer",
		round: min((previous?.round ?? 0) + 1, MAX_ROUNDS),
		fee: min(
			termsOf(state, player).price ?? 0,
			finances ? max(0, limitsLeft(finances).transfers) : 0,
		),
		salary: leagueFinances(leagueOf(state, club)).minimumSalary,
		years: 1,
		season: state.season.year,
		status: "open",
	};
	const contract = contractFor(state, player, club, offer);
	const reasons = reasonsFor(state, player, club, offer);
	const decision = {
		...reasons,
		points: { ...reasons?.points, lastResort: NEEDS.lastDay },
	};
	const deal = closeDeal(state, offer, contract);
	return {
		career: deal.career,
		facts: [
			{ ...madeFact(offer, contract), decision },
			answered(offer, "player", "accept"),
			...deal.facts,
		],
	};
}
