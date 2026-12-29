import type { MarketOutlook } from "@rift-legends/contracts";
import {
	type Club,
	type componentsOf,
	type Employment,
	type PlayerSituation,
	playerComponents,
	type Terms,
} from "../market/decision";
import { idiv, max } from "../math/int";
import { appraiserOf } from "./market-appraisal";
import {
	contractOf,
	leagueValuing,
	type MarketPlayer,
	type MarketState,
	situationOf,
} from "./market-people";
import { agingOf, fairSalary, valueIn } from "./market-value";

// How a player sees the user's club before he answers (plan 17, F1; #1885,
// #1886): the factors of his answer with what the user can see of him and
// nothing else. The contract in his card and the form of an offer share it, and
// `staff-seen.ts` does the same for the staff.

export type SeenReason = MarketOutlook["reasons"][number];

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

/** What someone of his value earns, by the range of it on screen. */
export function usualSalary(state: MarketState, player: MarketPlayer) {
	const league = leagueValuing(state, player, state.career.team);
	const value = appraiserOf(state)(player.id, valueIn(state, player, league));
	return {
		min: fairSalary(value.min, league),
		middle: fairSalary(idiv(value.min + value.max, 2), league),
		max: fairSalary(value.max, league),
	};
}

/**
 * His situation as the user knows it: his wage by the range of his value on
 * screen, and of another club, nothing of how it has treated him.
 */
export function seenBy(
	state: MarketState,
	player: MarketPlayer,
	salary = usualSalary(state, player).middle,
): PlayerSituation {
	const { team } = state.career;
	const { current, ...situation } = situationOf(state, player, team, 0, salary);
	return {
		...situation,
		current:
			current && player.team !== team
				? { ...current, requestsMet: 0 }
				: current,
	};
}

export type Guessed = Partial<Record<SeenReason["factor"], boolean>>;
type Components = ReturnType<typeof componentsOf>;

/** What of someone under contract is only estimated, or not on screen. */
function guessedOf(state: MarketState, player: MarketPlayer): Guessed {
	const isAging = agingOf(state, player).estimated;
	const contract = contractOf(state, player.id);
	return {
		money: true,
		loyalty: player.team !== null && player.team !== state.career.team,
		stability: !!contract?.estimated.includes("untilSeason") || isAging,
	};
}

export const seenReasons = (
	components: Components,
	guessed: Guessed,
): SeenReason[] =>
	components.map(({ factor, weight, points }) => ({
		factor,
		weight,
		effect: effectOf(points),
		estimated: guessed[factor] ?? false,
	}));

/**
 * What weighs in the terms they have now, with a season more if they end.
 * `weighedAt` tells it of any terms.
 */
export function onTermsNow(
	{
		current,
		season,
		fairSalary: usual,
	}: Pick<PlayerSituation, "season" | "fairSalary"> & {
		readonly current: Employment | null;
	},
	weighedAt: (terms: Terms) => Components,
): Components {
	const remaining = current ? current.untilSeason - season + 1 : 1;
	// Without a contract, whatever they get depends on the offer.
	const salary = current?.salary ?? usual;
	const seenAt = (years: number) => weighedAt({ salary, years });
	// The year more of a contract that ends is no part of what he earns.
	const wage = seenAt(remaining).filter(({ factor }) => factor === "money");
	const rest = seenAt(current ? max(LEAST_YEARS, remaining) : remaining).filter(
		({ factor }) => factor !== "money",
	);
	return [...wage, ...rest];
}

/** How he sees `here` on the terms he has now. */
export const reasonsNow = (
	state: MarketState,
	player: MarketPlayer,
	situation: PlayerSituation,
	here: Club,
): SeenReason[] =>
	seenReasons(
		onTermsNow(situation, (terms) =>
			playerComponents(situation, { ...here, ...terms }),
		),
		{ ...guessedOf(state, player), money: situation.current !== null },
	);

/** How he would see an offer of the user's club. */
export const reasonsFor = (
	state: MarketState,
	player: MarketPlayer,
	offer: Club & Terms,
): SeenReason[] =>
	seenReasons(
		playerComponents(seenBy(state, player), offer),
		guessedOf(state, player),
	);
