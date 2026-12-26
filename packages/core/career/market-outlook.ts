import {
	MAX_CONTRACT_YEARS,
	type MarketOutlook,
	type marketQueries,
	playerId,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { leagueFinances } from "../content/league-finances";
import {
	type Club,
	type PlayerSituation,
	playerComponents,
	prefersLong,
} from "../market/decision";
import { idiv, max } from "../math/int";
import { reject } from "../server/reject";
import type { CareerState } from "./career";
import { clubSeasons, countedSeasons } from "./club-years";
import { type Rejected, termsOf } from "./market-answers";
import { appraiserOf, clubMarket } from "./market-appraisal";
import { canTrade, tradersOn } from "./market-calendar";
import { coverOf } from "./market-cover";
import { departureRefusal, importSlotOf } from "./market-imports";
import {
	contractOf,
	leagueOf,
	leagueValuing,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	playsIn,
	rivalIn,
	situationOf,
} from "./market-people";
import { openMarket } from "./market-quote";
import { draftRelease } from "./market-release";
import { agingOf, fairSalary, valueIn } from "./market-value";
import { draftOffer } from "./negotiation";

// The `market.outlook` query (plan 17, F1 to F3; #1885): what a player minds of
// the user's club and what can be done with him. It weighs the same factors as
// his answer to an offer, with what the user can see of him and nothing else.

type Reason = MarketOutlook["reasons"][number];
type Actions = MarketOutlook["actions"];

/** A contract that ends this season only goes on with one more. */
const LEAST_YEARS = 2;

/** From each amount of points on, its step. */
const STEPS = [
	[9, 3],
	[4, 2],
	[1, 1],
] as const;

export function effectOf(points: number) {
	const size = points < 0 ? -points : points;
	const step = STEPS.find(([from]) => size >= from)?.[1] ?? 0;
	return points < 0 ? -step : step;
}

/**
 * His situation as the user knows it: his wage by the range of his value on
 * screen, and of another club, nothing of how it has treated him.
 */
function seenBy(state: MarketState, player: MarketPlayer): PlayerSituation {
	const { team } = state.career;
	const { current, ...situation } = situationOf(state, player, team, 0);
	const league = leagueValuing(state, player, team);
	const { min, max: most } = appraiserOf(state)(
		player.id,
		valueIn(state, player, league),
	);
	return {
		...situation,
		fairSalary: fairSalary(idiv(min + most, 2), league),
		current:
			current && player.team !== team
				? { ...current, requestsMet: 0 }
				: current,
	};
}

function reasonsOf(
	state: MarketState,
	player: MarketPlayer,
	situation: PlayerSituation,
	here: Club,
): Reason[] {
	const { current, season } = situation;
	const terms = contractOf(state, player.id)?.estimated ?? [];
	const estimated: Partial<Record<Reason["factor"], boolean>> = current
		? {
				money: true,
				loyalty: player.team !== state.career.team,
				stability:
					terms.includes("untilSeason") || agingOf(state, player).estimated,
			}
		: { stability: agingOf(state, player).estimated };
	const remaining = current ? current.untilSeason - season + 1 : 1;
	const seenAt = (years: number) =>
		playerComponents(situation, {
			...here,
			// Without a contract, whatever he gets depends on the offer.
			salary: current?.salary ?? situation.fairSalary,
			years,
		});
	// The year more of a contract that ends is no part of what he earns.
	const wage = seenAt(remaining).filter(({ factor }) => factor === "money");
	const rest = seenAt(current ? max(LEAST_YEARS, remaining) : remaining).filter(
		({ factor }) => factor !== "money",
	);
	return [...wage, ...rest].map(({ factor, weight, points }) => ({
		factor,
		weight,
		effect: effectOf(points),
		estimated: estimated[factor] ?? false,
	}));
}

const goalOf = (club: Club) =>
	club.titleContender
		? "title"
		: club.internationalContender
			? "international"
			: null;

const placeOf = (club: Club) =>
	club.sameRegion ? "home" : club.speaksLanguage ? "language" : "away";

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
		teamLevel: club.teamLevel,
		goal: goalOf(club),
		rival: rival ? playerId.parse(rival.id) : null,
		place: placeOf(club),
		seasons: been.before + been.inCareer,
		countedSeasons: countedSeasons(been),
	};
};

const because = (refusal: Rejected | null) => ({
	refusal: refusal?.error ?? null,
});

const NONE: Actions = {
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
	const { owed, refusal } = draftRelease(state, { team, player: player.id });
	return {
		...NONE,
		renew: offering(0),
		sell: because(halted ?? saleRefusal(state, player, price)),
		release: { ...because(halted ?? refusal), cost: owed?.salary ?? 0 },
	};
}

export function marketOutlook(
	career: CareerState,
	{ player: id }: z.infer<(typeof marketQueries)["market.outlook"]>,
): MarketOutlook | null {
	const state = clubMarket(career);
	const player = state && playerIn(state, id);
	if (!state || !player || !playsIn(state, player)) return null;
	const { team } = state.career;
	const situation = seenBy(state, player);
	const { current } = situation;
	const here = offerFrom(state, player, team, { id, salary: 0, years: 1 });
	const open = openMarket(career);
	return {
		reasons: reasonsOf(state, player, situation, here),
		here: clubView(state, player, here),
		now: current && clubView(state, player, current),
		prefers: prefersLong(situation.age) ? "long" : "short",
		importSlot: importSlotOf(state, player, team),
		actions: actionsOf(state, player, open.ok ? null : open),
	};
}
