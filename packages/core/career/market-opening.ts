import {
	MAX_CONTRACT_YEARS,
	type MarketOpening,
	type MarketTerms,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { transferTerms } from "../market/transfer";
import { idiv, max } from "../math/int";
import type { CareerState } from "./career";
import { appraiserOf } from "./market-appraisal";
import { asksToday } from "./market-asks";
import type { PlayerAsked } from "./market-outlook";
import {
	contractOf,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	playerIn,
	playsIn,
} from "./market-people";
import { openMarket } from "./market-quote";
import { usualSalary } from "./market-seen";
import { valueIn } from "./market-value";
import { draftOffer, isShortRenewal, talksIn } from "./negotiation";

// The `market.opening` query (plan 17, market screen, O1 and O3; #1886): the
// terms the form of the user's next offer for a player starts from.

/** The seasons of a first offer, when the rules allow so few. */
export const FIRST_YEARS = 2;
const YEARS = Array.from({ length: MAX_CONTRACT_YEARS }, (_, i) => i + 1);

/** The middle of what his club asks for, by the range of his value on screen. */
function feeFor(state: MarketState, player: MarketPlayer) {
	if (player.team === null || player.team === state.career.team) return 0;
	const league = leagueOf(state, player.team);
	const { min, max: most } = appraiserOf(state)(
		player.id,
		valueIn(state, player, league),
	);
	const contract = contractOf(state, player.id) ?? null;
	const middle = idiv(min + most, 2);
	return transferTerms(contract, state.season.year, middle).price ?? 0;
}

function firstTerms(state: MarketState, player: MarketPlayer): MarketTerms {
	const { minimumSalary } = leagueFinances(leagueOf(state, state.career.team));
	const salary = contractOf(state, player.id)?.salary ?? 0;
	return {
		fee: feeFor(state, player),
		salary: max(minimumSalary, player.team === null ? 0 : salary),
		years: FIRST_YEARS,
	};
}

/** The last offer of this window, with what was asked for in its place. */
export function lastTerms(
	state: MarketState,
	person: { readonly id: string; readonly team: string | null },
) {
	const { previous } = talksIn(state, state.career.team, person.id);
	// Whoever has changed club since is a new offer.
	if (!previous || previous.to !== person.team) return null;
	const { fee, salary, years } = previous;
	const asks = asksToday(state, previous);
	const toClub = asks?.by === "club";
	const terms: MarketTerms = {
		fee: toClub ? asks.amount : fee,
		salary: asks && !toClub ? asks.amount : salary,
		years,
	};
	return { previous, terms };
}

/** The fewest years the rules allow, if any, with the `contract` they have. */
export const fewestYears = (
	state: MarketState,
	{ team }: { readonly team: string | null },
	contract: Parameters<typeof isShortRenewal>[2],
) =>
	YEARS.find(
		(years) =>
			team !== state.career.team ||
			!isShortRenewal(state.season, years, contract),
	);

export function marketOpening(
	career: CareerState,
	{ player: id }: PlayerAsked,
): MarketOpening | null {
	const state = openMarket(career);
	const player = state.ok && playerIn(state, id);
	if (!state.ok || !player || !playsIn(state, player)) return null;
	const { team } = state.career;
	const minYears = fewestYears(state, player, contractOf(state, id));
	if (minYears === undefined) return null;
	const start = lastTerms(state, player)?.terms ?? firstTerms(state, player);
	const terms = { ...start, years: max(minYears, start.years) };
	const draft = draftOffer(state, { ...terms, player: id, from: team });
	if (!draft.ok) return null;
	const { min, max: most } = usualSalary(state, player);
	const { kind, round } = draft.offer;
	return { kind, round, terms, minYears, usualSalary: { min, max: most } };
}
