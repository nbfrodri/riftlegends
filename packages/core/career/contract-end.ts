import { type PlayerContract, ROLES, type Role } from "@rift-legends/contracts";
import { lineupsOf } from "../content/content-index";
import type { Emitted } from "../server/dispatcher";
import { type MarketStep, signedTerms, withMarketFacts } from "./market-deals";
import {
	contractFor,
	everyone,
	isUsers,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { hush } from "./market-quiet";
import { type LetGo, renewSquads } from "./market-renewals";
import { valueIn } from "./market-value";
import { renewedSince } from "./requests";

// The end of the players' contracts as the preseason opens (plan 17, R5;
// #1618). The staff's do not end yet (#1945).

type PlayerId = PlayerContract["player"];

const inClub = (
	player: MarketPlayer | undefined,
): player is MarketPlayer & { readonly team: string } =>
	player !== undefined && player.team !== null;

/**
 * The positions with no more players than clubs, in which a club that loses
 * its own has nobody to sign (W5): only a short league has them. The players
 * of clubs out of the career are not in the market.
 */
function scarceRoles({ season }: MarketState): ReadonlySet<Role> {
	const { teams } = season.graph;
	const players = everyone(season).filter(
		({ team }) => team === null || teams.has(team),
	);
	return new Set(
		ROLES.filter(
			(role) =>
				players.filter((player) => player.role === role).length <= teams.size,
		),
	);
}

const slotOf = ({ team, role }: { team: string | null; role: Role }) =>
	`${team}/${role}`;

/**
 * Who leaves. An AI club loses everyone it did not renew, as it can sign
 * someone else (#1742). The user's club, which could not play without a
 * position (#1743), and an AI club in a scarce one keep the starter unless
 * someone under contract covers him.
 */
function leavers(
	state: MarketState,
	ending: readonly (MarketPlayer & { readonly team: string })[],
): ReadonlySet<PlayerId> {
	const { career, season } = state;
	const ids = new Set(ending.map(({ id }) => id));
	const signed = new Set<string>(
		career.contracts.flatMap((contract) =>
			"player" in contract && !ids.has(contract.player)
				? [contract.player]
				: [],
		),
	);
	const covered = new Set(
		everyone(season)
			.filter(({ id }) => signed.has(id))
			.map(slotOf),
	);
	const first = lineupsOf(ending);
	const scarce = scarceRoles(state);
	const isReplaceable = (player: (typeof ending)[number]) =>
		(!isUsers(career, player.team) && !scarce.has(player.role)) ||
		covered.has(slotOf(player)) ||
		first.get(player.team)?.get(player.role)?.id !== player.id;
	return new Set(ending.filter(isReplaceable).map(({ id }) => id));
}

/** One more season for the salary he had, as the user decided (#1886). */
function extension(
	state: MarketState,
	player: MarketPlayer & { readonly team: string },
	{ salary }: PlayerContract,
) {
	const league = leagueOf(state, player.team);
	const value = valueIn(state, player, league);
	return contractFor(state, player, player.team, { salary, years: 1 }, value);
}

/**
 * The end of the players' contracts once clubs and players decide (R5). The AI
 * clubs renew who they want and lose the rest; the user's, whose renewals were
 * during the season, only whoever leaves nobody without a position (#1743).
 */
export function settleContracts(state: MarketState): MarketStep & {
	/** Whoever an AI club renewed; an extension is not what he asked for. */
	readonly renewed: ReadonlySet<string>;
} {
	const renewed = renewSquads(state);
	const ended = endContracts(
		{ ...state, career: renewed.career },
		renewed.letGo,
	);
	const settled = hush(state.career, {
		career: ended.career,
		facts: [...renewed.facts, ...ended.facts],
	});
	return { ...settled, renewed: renewedSince(state.career, renewed.career) };
}

/** Ends the contracts that do not reach the season of `state`. */
function endContracts(state: MarketState, letGo: LetGo): MarketStep {
	const { career, season, day } = state;
	const ended = new Map(
		career.contracts.flatMap((contract) =>
			"player" in contract && contract.untilSeason < season.year
				? [[contract.player, contract] as const]
				: [],
		),
	);
	const ending = [...ended.keys()]
		.map((id) => playerIn(state, id))
		.filter(inClub);
	const leaving = leavers(state, ending);
	const kept = new Map<string, PlayerContract>();
	const facts = ending.map((player): Emitted => {
		const { id, team } = player;
		const old = ended.get(id);
		if (!old || leaving.has(id)) {
			const decision = letGo.get(id);
			return {
				type: "contract.expired",
				day,
				player: id,
				team,
				...(decision && { decision }),
			};
		}
		const contract = extension(state, player, old);
		kept.set(id, contract);
		return {
			type: "contract.renewed",
			day,
			player: id,
			team,
			contract: signedTerms(contract),
		};
	});
	const next = withMarketFacts(state, facts);
	const extended = ending
		.filter(({ id, team }) => kept.has(id) && isUsers(career, team))
		.map(({ id }) => id);
	return {
		career: {
			...next,
			market: { ...next.market, extended },
			contracts: next.contracts.map((contract) =>
				"player" in contract
					? (kept.get(contract.player) ?? contract)
					: contract,
			),
		},
		facts,
	};
}
