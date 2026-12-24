import type {
	MarketNegotiation,
	PlayerContract,
	Role,
} from "@rift-legends/contracts";
import { limitsLeft } from "../finance/limits";
import { max, min } from "../math/int";
import { reject } from "../server/reject";
import type { Career } from "./career";
import type { Rejected } from "./market-answers";
import { awaitsAnswer, clubFinances } from "./market-budget";
import { tradersOn } from "./market-calendar";
import {
	isUsers,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { squadsOf } from "./market-squads";

// Whether a club can go on playing without someone (plan 17, N2, K4 and W5;
// #1742). Nobody can play a day without a position, so a club does not lose the
// only one who plays it, by sale or by clause, unless it has time to replace
// him, nor then does anyone take the last one it could sign. It is the same for
// whoever buys and whoever sells.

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

/** Whether each club can sign on a day. */
type Traders = (team: string) => boolean;

/** Who can sign today and who still can tomorrow. */
export interface Trading {
	readonly trades: Traders;
	readonly tradesNext: Traders;
}

/** Who plays a position and who could replace whom, on one day. */
export interface Cover {
	/** Why `buyer` cannot take him, from his club or free, if so. */
	readonly refusal: (player: MarketPlayer, buyer: string) => Rejected | null;
	/** Whether, from tomorrow, a club without anyone may find nobody left. */
	readonly runsOut: (club: string) => boolean;
}

/** What a club can pay for a transfer and for a salary. */
interface Money {
	readonly transfers: number;
	readonly wages: number;
}

/** The unanswered offers of `club` for someone who plays `role`. */
export const awaitedBy =
	(state: MarketState, club: string, role: Role) =>
	(offer: MarketNegotiation) =>
		offer.from === club &&
		"player" in offer &&
		awaitsAnswer(offer) &&
		playerIn(state, offer.player)?.role === role;

/** What `club` could pay for a `role` if it waited for nobody else's answer. */
function moneyOf(state: MarketState, club: string, role: Role): Money {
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

/** The players of a position in one club, or the free ones. */
interface Pool {
	readonly team: string | null;
	readonly size: number;
	/** Who can still move, with the most he would cost. */
	readonly movable: readonly { id: string; fee: number; salary: number }[];
}

/** Where to look for someone: not in the user's club, which decides itself. */
function poolsOf(
	{ career, season }: MarketState,
	players: readonly MarketPlayer[],
): Pool[] {
	const contracts = new Map<string, PlayerContract>(
		career.contracts.flatMap((contract) =>
			"player" in contract ? [[contract.player, contract] as const] : [],
		),
	);
	const teams = new Set(players.map(({ team }) => team));
	return [...teams]
		.filter((team) => !isUsers(career, team))
		.map((team) => {
			const own = players.filter((player) => player.team === team);
			// Nobody changes club twice in a season.
			const movable = own.filter(
				({ id }) => career.market.joined[id] !== season.year,
			);
			return {
				team,
				size: own.length,
				movable: movable.map(({ id }) => {
					const contract = team === null ? undefined : contracts.get(id);
					return {
						id,
						fee: contract?.buyout ?? 0,
						salary: contract?.salary ?? 0,
					};
				}),
			};
		});
}

/** How many of a pool someone with this money could sign, without `gone`. */
function payableIn(
	{ team, size, movable }: Pool,
	{ transfers, wages }: Money,
	gone: MarketPlayer | undefined,
) {
	const payable = movable.filter(
		({ id, fee, salary }) =>
			id !== gone?.id && fee <= transfers && salary <= wages,
	).length;
	if (team === null) return payable;
	const left = gone?.team === team ? size - 1 : size;
	// A club keeps one.
	return min(payable, max(0, left - 1));
}

/**
 * How a club without anyone in a position finds someone (M2). Each of them
 * keeps as many players it can pay as clubs there are without one, so that
 * whoever signs first leaves someone for the rest. Nobody, the user included,
 * takes a player who breaks that.
 */
export function coverOf(
	state: MarketState,
	role: Role,
	{ trades, tradesNext }: Trading,
): Cover {
	const { clubs, byRole } = squadsOf(state);
	const players = byRole.get(role) ?? [];
	const short = [...clubs.values()]
		.filter(({ team, starters }) => !starters.has(role) && trades(team))
		.map(({ team }) => team);
	const money = new Map<string, Money>();
	let pools: readonly Pool[] | undefined;
	/** How many players `club` could sign and pay, without `gone`. */
	function within(club: string, on: Traders, gone?: MarketPlayer) {
		const own = money.get(club) ?? moneyOf(state, club, role);
		money.set(club, own);
		pools ??= poolsOf(state, players);
		return pools
			.filter(({ team }) => team === null || on(team))
			.reduce((total, pool) => total + payableIn(pool, own, gone), 0);
	}
	/** The players `club` has to spare while so many clubs need one. */
	const margin = (club: string, needed: number, gone?: MarketPlayer) =>
		within(club, tradesNext(club) ? tradesNext : trades, gone) - needed;
	return {
		refusal(player, buyer) {
			const { team } = player;
			if (team === buyer) return null;
			const loses = team !== null && !isCovered(state, player);
			const refused = reject("roster-minimum", { role });
			if (loses && !tradesNext(team)) return refused;
			const left = short.filter((club) => club !== buyer);
			if (loses) left.push(team);
			const strands = left.some((club) => {
				const after = margin(club, left.length, player);
				// What leaves a club in trouble no worse goes on.
				return (
					after < 0 && (club === team || after < margin(club, short.length))
				);
			});
			return strands ? refused : null;
		},
		runsOut: (club) =>
			short.includes(club) && within(club, tradesNext) < short.length,
	};
}

/**
 * Why `buyer` cannot take `player` today, if so: it would leave a club, his or
 * another, without anyone in his position and without time, or players it can
 * pay, to replace him.
 */
export const lossRefusal = (
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
) =>
	coverOf(state, player.role, {
		trades: tradersOn(state.season, "transfer", state.day),
		tradesNext: tradersOn(state.season, "transfer", state.day + 1),
	}).refusal(player, buyer);
