import { SCALE } from "../../math/fixed";
import { ceilDiv, idiv, min, roundHalfEven } from "../../math/int";
import { stepAbove, stepBelow } from "./ladder";
import type {
	BetOn,
	ClubEvent,
	ClubNow,
	Commitment,
	Effect,
	Option,
	Target,
} from "./shape";

// An option with its figures (plan 55, R1): what it would do to this club, or
// nothing when the club cannot take it. No cap clips a figure (R4).

type SeasonOf = "this" | "next";

export type OfferedEffect =
	| {
			readonly kind: "transfers" | "wageCap";
			readonly season: SeasonOf;
			/** Dollars, below zero when it costs. */
			readonly amount: number;
			readonly share: number;
			readonly until?: "splitWindow";
	  }
	| {
			readonly kind: "target";
			readonly target: Target;
			readonly harder: boolean;
	  };

type Pledge =
	| { readonly kind: "place"; readonly target: Target }
	| Exclude<Commitment, { kind: "place" }>;

export interface OfferedOption {
	readonly id: string;
	readonly effects: readonly OfferedEffect[];
	/** What it leaves pending. A bet won counts as kept. */
	readonly later?: {
		readonly on:
			| Pledge
			| { readonly kind: "bet"; readonly on: BetOn; readonly odds: number };
		readonly kept: readonly OfferedEffect[];
		readonly broken: readonly OfferedEffect[];
	};
}

/** The odds a bet is offered at (P5). */
const FAIR_ODDS = { low: 1500, high: 7000 };

function targetEffect(
	to: Extract<Effect, { kind: "target" }>["to"],
	{ nextSplit }: ClubNow,
	event: ClubEvent,
): OfferedEffect[] {
	if (!nextSplit) return [];
	const step =
		to === "down"
			? stepBelow(nextSplit)
			: to === "up"
				? stepAbove(nextSplit)
				: placeAbove(nextSplit, event);
	return step
		? [{ kind: "target", target: step.target, harder: to !== "down" }]
		: [];
}

const placeAbove = (nextSplit: ClubNow["nextSplit"], event: ClubEvent) =>
	nextSplit && event.kind === "objectiveMet"
		? stepAbove(nextSplit, event.placement)
		: undefined;

function fitWages(
	{ upTo, price, spending }: Extract<Effect, { kind: "fitWages" }>,
	{ wages, wageCap, transferBudget }: ClubNow,
): OfferedEffect[] {
	const rise = min(
		wages - wageCap,
		min(
			idiv(wageCap * upTo, SCALE),
			idiv(transferBudget * spending, SCALE * price),
		),
	);
	if (rise <= 0) return [];
	const cost = rise * price;
	return [
		{
			kind: "wageCap",
			season: "this",
			amount: rise,
			share: ceilDiv(rise * SCALE, wageCap),
		},
		{
			kind: "transfers",
			season: "this",
			amount: -cost,
			share: -ceilDiv(cost * SCALE, transferBudget),
		},
	];
}

/** `effect` in figures: empty when it would change nothing. */
function figuresOf(
	effect: Effect,
	club: ClubNow,
	event: ClubEvent,
): OfferedEffect[] {
	if (effect.kind === "target") return targetEffect(effect.to, club, event);
	if (effect.kind === "fitWages") return fitWages(effect, club);
	const { share, season = "this", ...rest } = effect;
	const base = effect.kind === "transfers" ? club.transferBudget : club.wageCap;
	const amount = roundHalfEven(base * share, SCALE);
	return amount === 0 ? [] : [{ ...rest, season, share, amount }];
}

/** All of `effects` in figures, or `null` if one of them does nothing. */
function allFigures(
	effects: readonly Effect[],
	club: ClubNow,
	event: ClubEvent,
): OfferedEffect[] | null {
	const figures = effects.map((effect) => figuresOf(effect, club, event));
	return figures.some(({ length }) => length === 0) ? null : figures.flat();
}

function pledgeOf(
	promise: Commitment,
	club: ClubNow,
	event: ClubEvent,
): Pledge | null {
	if (promise.kind !== "place") return promise;
	const step = placeAbove(club.nextSplit, event);
	return step ? { kind: "place", target: step.target } : null;
}

/** Winning pays `1 - odds` of the stake and losing costs the rest (P5). */
function betOf(
	{ bet, stake }: Extract<NonNullable<Option["later"]>, { bet: BetOn }>,
	club: ClubNow,
	event: ClubEvent,
): OfferedOption["later"] | null {
	const odds = club.odds[bet];
	if (odds === undefined || odds < FAIR_ODDS.low || odds > FAIR_ODDS.high)
		return null;
	const won = roundHalfEven(stake.share * (SCALE - odds), SCALE);
	const kept = allFigures([{ ...stake, share: won }], club, event);
	const broken = allFigures(
		[{ ...stake, share: won - stake.share }],
		club,
		event,
	);
	return kept && broken && { on: { kind: "bet", on: bet, odds }, kept, broken };
}

function laterOf(
	later: NonNullable<Option["later"]>,
	club: ClubNow,
	event: ClubEvent,
): OfferedOption["later"] | null {
	if ("bet" in later) return betOf(later, club, event);
	const on = pledgeOf(later.promise, club, event);
	const kept = allFigures(later.kept ?? [], club, event);
	const broken = allFigures(later.broken ?? [], club, event);
	return on && kept && broken && { on, kept, broken };
}

/** What `effects` move of `kind` now, in dollars. */
const movedNow = (
	effects: readonly OfferedEffect[],
	kind: "transfers" | "wageCap",
) =>
	effects.reduce(
		(total, effect) =>
			effect.kind === kind && effect.season === "this"
				? total + effect.amount
				: total,
		0,
	);

function affordable(effects: readonly OfferedEffect[], club: ClubNow) {
	const cost = -movedNow(effects, "transfers");
	const rise = movedNow(effects, "wageCap");
	return (
		(cost <= 0 || cost <= club.transfersLeft) &&
		(rise <= 0 ||
			club.leagueCap === undefined ||
			club.wageCap + rise <= club.leagueCap)
	);
}

/** `option` for `club`, or `null` when it is not possible (S5). */
export function offerOption(
	{ id, effects: raw = [], later: pending }: Option,
	club: ClubNow,
	event: ClubEvent,
): OfferedOption | null {
	const effects = allFigures(raw, club, event);
	if (!effects || !affordable(effects, club)) return null;
	if (!pending) return { id, effects };
	const later = laterOf(pending, club, event);
	return later ? { id, effects, later } : null;
}
