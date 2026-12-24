import type { MarketNegotiation, Role } from "@rift-legends/contracts";
import { limitsLeft } from "../finance/limits";
import { min } from "../math/int";
import { reject } from "../server/reject";
import type { Career } from "./career";
import type { Rejected } from "./market-answers";
import { awaitsAnswer, clubFinances } from "./market-budget";
import { tradersOn } from "./market-calendar";
import {
	contractOf,
	everyone,
	isUsers,
	type MarketPlayer,
	type MarketState,
	playerIn,
	playsIn,
} from "./market-people";
import { squadsOf } from "./market-squads";

// Whether a club can go on playing without someone (plan 17, N2, K4 and W5;
// #1742). Nobody can play a day without a position, so a club does not lose the
// only one who plays it, by sale or by clause, unless it can replace him. It is
// the same for whoever buys and whoever sells. An AI club that still finds
// nobody has its last resort (market-last-resort.ts).

/** Whether a club has paid his clause and waits for his answer (N2). */
export const isClausePaid = ({ market }: Career, player: string) =>
	market.negotiations.some(
		(offer) =>
			"player" in offer &&
			offer.player === player &&
			offer.kind === "buyout" &&
			awaitsAnswer(offer),
	);

/**
 * Whether his club has someone else in his position. Whoever leaves by a
 * clause already paid does not count: nobody can stop it.
 */
export const isCovered = (state: MarketState, player: MarketPlayer) =>
	squadsOf(state)
		.matesOf(player)
		.some(({ id }) => !isClausePaid(state.career, id));

/** The unanswered offers of `club` for someone who plays `role`. */
export const awaitedBy =
	(state: MarketState, club: string, role: Role) =>
	(offer: MarketNegotiation) =>
		offer.from === club &&
		"player" in offer &&
		awaitsAnswer(offer) &&
		playerIn(state, offer.player)?.role === role;

/** What `club` could pay for a `role` if it waited for nobody else's answer. */
function moneyOf(state: MarketState, club: string, role: Role) {
	const { career } = state;
	const isAwaited = awaitedBy(state, club, role);
	const negotiations = career.market.negotiations.filter(
		(offer) => !isAwaited(offer),
	);
	const market = { ...career.market, negotiations };
	const finances = clubFinances(
		{ ...state, career: { ...career, market } },
		club,
	);
	if (!finances) return { transfers: 0, wages: 0 };
	const { transfers, wages, leagueWages } = limitsLeft(finances);
	return { transfers, wages: min(wages, leagueWages ?? wages) };
}

/**
 * Whether the user's club, with one more, would still leave a player for each
 * of the others. Only the user can keep so many: whoever the AI clubs have to
 * spare or let go is there for one of them that has nobody.
 */
function leavesEnough(state: MarketState, role: Role) {
	const { career, season } = state;
	const elsewhere = everyone(season).filter(
		(player) =>
			player.role === role &&
			!isUsers(career, player.team) &&
			playsIn(state, player),
	);
	return elsewhere.length >= season.graph.teams.size;
}

/** Why `buyer` cannot take him, from his club or free, if so. */
type Refusal = (player: MarketPlayer, buyer: string) => Rejected | null;

/** Who can lose a player of `role`, by the clubs that can sign tomorrow. */
export function coverOf(
	state: MarketState,
	role: Role,
	tradesNext: (team: string) => boolean,
): Refusal {
	const { career, season } = state;
	/** Whether he can still move: nobody changes club twice in a season. */
	const canMove = (player: MarketPlayer) =>
		career.market.joined[player.id] !== season.year &&
		(player.team === null ||
			// The user decides for their own.
			(!isUsers(career, player.team) &&
				tradesNext(player.team) &&
				isCovered(state, player)));
	let movable: { team: string | null; fee: number; salary: number }[];
	/** Whether `club` could pay someone tomorrow. */
	function findsSomeone(club: string) {
		movable ??= (squadsOf(state).byRole.get(role) ?? [])
			.filter(canMove)
			.map(({ id, team }) => {
				const contract = team === null ? undefined : contractOf(state, id);
				return {
					team,
					fee: contract?.buyout ?? 0,
					salary: contract?.salary ?? 0,
				};
			});
		const { transfers, wages } = moneyOf(state, club, role);
		return movable.some(
			({ team, fee, salary }) =>
				team !== club && fee <= transfers && salary <= wages,
		);
	}
	return (player, buyer) => {
		const { team } = player;
		if (team === buyer) return null;
		const loses = team !== null && !isCovered(state, player);
		const strands = loses && !(tradesNext(team) && findsSomeone(team));
		const hoards = isUsers(career, buyer) && !leavesEnough(state, role);
		return strands || hoards ? reject("roster-minimum", { role }) : null;
	};
}

/**
 * Why `buyer` cannot take `player` today, if so: his club would have nobody in
 * his position, nor the time or anyone to replace him, or the user would leave
 * too few for the other clubs.
 */
export const lossRefusal = (
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
) =>
	coverOf(
		state,
		player.role,
		tradersOn(state.season, "transfer", state.day + 1),
	)(player, buyer);
