import {
	MAX_CONTRACT_YEARS,
	type MarketOutlook,
	type marketQueries,
	playerId,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { leagueFinances } from "../content/league-finances";
import { type Club, type Prospects, prefersLong } from "../market/decision";
import { reject } from "../server/reject";
import type { CareerState } from "./career";
import { clubSeasons, countedSeasons } from "./club-years";
import { type Rejected, termsOf } from "./market-answers";
import { clubMarket } from "./market-appraisal";
import { canTrade, tradersOn } from "./market-calendar";
import { marketChemistry } from "./market-chemistry";
import { coverOf } from "./market-cover";
import { departureRefusal, importSlotOf } from "./market-imports";
import {
	isUsers,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	playsIn,
	rivalIn,
} from "./market-people";
import { openMarket } from "./market-quote";
import { draftRelease } from "./market-release";
import { reasonsNow, seenBy } from "./market-seen";
import { draftOffer } from "./negotiation";
import { promiseTo } from "./request-wishes";

// The `market.outlook` query (plan 17, F1 to F3; #1885): what a player minds of
// the user's club and what can be done with him. It weighs the same factors as
// his answer to an offer, with what the user can see of him and nothing else.

type Actions = MarketOutlook["actions"];
/** A player, and not someone of the staff (`staff-outlook.ts`). */
export type PlayerAsked = Extract<
	z.infer<(typeof marketQueries)["market.outlook"]>,
	{ readonly player: string }
>;

const goalOf = (club: Prospects) =>
	club.titleContender
		? "title"
		: club.internationalContender
			? "international"
			: null;

const placeOf = (club: Prospects) =>
	club.sameRegion ? "home" : club.speaksLanguage ? "language" : "away";

/** What a club is for someone who has been there `seasons`. */
export const clubOutlook = (
	club: Prospects,
	seasons: number,
	countedSeasons = seasons,
): MarketOutlook["here"] => ({
	teamLevel: club.teamLevel,
	goal: goalOf(club),
	rival: null,
	place: placeOf(club),
	seasons,
	countedSeasons,
});

export const clubView = (
	state: MarketState,
	player: MarketPlayer,
	club: Club,
): MarketOutlook["here"] => {
	const rival = rivalIn(state, player, club.team);
	const been =
		player.team === club.team
			? clubSeasons(state, player)
			: { before: 0, inCareer: 0 };
	return {
		...clubOutlook(club, been.before + been.inCareer, countedSeasons(been)),
		rival: rival ? playerId.parse(rival.id) : null,
	};
};

export const because = (refusal: Rejected | null) => ({
	refusal: refusal?.error ?? null,
});

export const NONE: Actions = {
	offer: null,
	clause: null,
	renew: null,
	sell: null,
	release: null,
};

/**
 * Why no club could buy a player of the user's today, if so: the window, or
 * whom his own would be left with.
 */
function saleRefusal(
	state: MarketState,
	player: MarketPlayer,
	price: number | null,
): Rejected | null {
	const { career, season, day } = state;
	// Without a contract in force there is nothing to sell.
	if (price === null) return reject("wrong-action");
	if (!canTrade(season, "transfer", [career.team], day))
		return reject("window-closed");
	const refusalBy = coverOf(
		state,
		player.role,
		tradersOn(season, "transfer", day + 1),
	);
	const buyers = [...season.graph.teams.keys()].filter(
		(team) => team !== career.team,
	);
	const refusals = buyers.map((buyer) => refusalBy(player, buyer));
	const covered = refusals.includes(null) ? null : (refusals[0] ?? null);
	return covered ?? departureRefusal(state, player);
}

/** What the rules say of each thing the user could do with him (F2, F3). */
function actionsOf(
	state: MarketState,
	player: MarketPlayer,
	/** Why nothing at all can be done now, such as a day half played. */
	halted: Rejected | null,
): Actions {
	const { team } = state.career;
	/** With the terms easiest to accept by the rules. */
	const offering = (fee: number) => {
		const draft = draftOffer(state, {
			player: player.id,
			from: team,
			fee,
			salary: leagueFinances(leagueOf(state, team)).minimumSalary,
			years: MAX_CONTRACT_YEARS,
		});
		return because(halted ?? (draft.ok ? draft.refusal : draft));
	};
	if (player.team === null) return { ...NONE, offer: offering(0) };
	const { price, buyout } = termsOf(state, player);
	if (player.team !== team)
		return {
			...NONE,
			offer: offering(0),
			clause: buyout === null ? null : offering(buyout),
		};
	const breaks = promiseTo(state, player.id);
	const { owed, refusal } = draftRelease(state, { team, player: player.id });
	return {
		...NONE,
		renew: offering(0),
		sell: {
			...because(halted ?? saleRefusal(state, player, price)),
			...(breaks && { breaks }),
		},
		release: { ...because(halted ?? refusal), cost: owed?.salary ?? 0 },
	};
}

export function marketOutlook(
	career: CareerState,
	{ player: id }: PlayerAsked,
): MarketOutlook | null {
	const state = clubMarket(career);
	const player = state && playerIn(state, id);
	if (!state || !player || !playsIn(state, player)) return null;
	const { team } = state.career;
	const situation = seenBy(state, player);
	const { current } = situation;
	const here = offerFrom(state, player, team, { id, salary: 0, years: 1 });
	const open = openMarket(career);
	const chemistry = marketChemistry(state, player);
	return {
		...(chemistry && { chemistry }),
		reasons: reasonsNow(state, player, situation, here),
		here: clubView(state, player, here),
		now: current && clubView(state, player, current),
		prefers: prefersLong(situation.age) ? "long" : "short",
		importSlot: importSlotOf(state, player, team),
		...(isUsers(state.career, player.team) &&
			state.career.market.extended.includes(player.id) && {
				extended: true as const,
			}),
		actions: actionsOf(state, player, open.ok ? null : open),
	};
}
