import type { PlayerContract } from "@rift-legends/contracts";
import { lineupsOf } from "../content/content-index";
import { max } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { type MarketStep, signedTerms, withMarketFacts } from "./market-deals";
import {
	contractFor,
	everyone,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { fairSalary, valueIn } from "./market-value";
import { isUsers } from "./negotiation";

// The end of the players' contracts as the preseason opens (plan 17, R5;
// #1618). The staff's do not end yet (#1945).

type PlayerId = PlayerContract["player"];

const inClub = (
	player: MarketPlayer | undefined,
): player is MarketPlayer & { readonly team: string } =>
	player !== undefined && player.team !== null;

/**
 * Who leaves: those of the user's club with someone under contract in their
 * position. AI clubs neither renew nor sign yet (#1619), and a club without a
 * position cannot play, so everyone else stays one more season (#1742).
 */
function leavers(
	{ career, season }: MarketState,
	ending: readonly (MarketPlayer & { readonly team: string })[],
): ReadonlySet<PlayerId> {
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
			.filter(({ id, team }) => team === career.team && signed.has(id))
			.map(({ role }) => role),
	);
	const mine = ending.filter(({ team }) => isUsers(career, team));
	const first = lineupsOf(mine).get(career.team);
	return new Set(
		mine
			.filter(
				({ id, role }) => covered.has(role) || first?.get(role)?.id !== id,
			)
			.map(({ id }) => id),
	);
}

/** One more season, for no less than what he is worth now. */
function extension(
	state: MarketState,
	player: MarketPlayer & { readonly team: string },
	{ salary }: PlayerContract,
) {
	const league = leagueOf(state, player.team);
	const value = valueIn(state, player, league);
	const terms = { salary: max(salary, fairSalary(value, league)), years: 1 };
	return contractFor(state, player, player.team, terms, value);
}

/**
 * Ends the contracts that do not reach the season of `state`. Without
 * `userLoses`, the user's club extends its own as an AI club does.
 */
export function endContracts(
	state: MarketState,
	userLoses: boolean,
): MarketStep {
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
	const leaving = userLoses ? leavers(state, ending) : new Set<PlayerId>();
	const kept = new Map<string, PlayerContract>();
	const facts = ending.map((player): Emitted => {
		const { id, team } = player;
		const old = ended.get(id);
		if (!old || leaving.has(id))
			return { type: "contract.expired", day, player: id, team };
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
	if (!facts.length) return { career, facts };
	const next = withMarketFacts(state, facts);
	const { unsettled } = next.market;
	return {
		career: {
			...next,
			contracts: next.contracts.map((contract) =>
				"player" in contract
					? (kept.get(contract.player) ?? contract)
					: contract,
			),
			market: {
				...next.market,
				unsettled: unsettled.filter((id) => !leaving.has(id)),
			},
		},
		facts,
	};
}
