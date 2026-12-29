import { SCALE } from "../../math/fixed";
import { ceilDiv, idiv, min, roundHalfEven } from "../../math/int";
import { stepAbove, stepBelow } from "./ladder";
import type {
	BetOn,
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
	| { readonly kind: Exclude<Commitment["kind"], "place"> };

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
	to: "up" | "down",
	{ nextSplit }: ClubNow,
): OfferedEffect[] {
	const step = nextSplit && (to === "up" ? stepAbove : stepBelow)(nextSplit);
	return step
		? [{ kind: "target", target: step.target, harder: to === "up" }]
		: [];
}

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
function figuresOf(effect: Effect, club: ClubNow): OfferedEffect[] {
	if (effect.kind === "target") return targetEffect(effect.to, club);
	if (effect.kind === "fitWages") return fitWages(effect, club);
	if ("until" in effect && club.windowCloses.betweenSplits === null) return [];
	const { share, season = "this", ...rest } = effect;
	const base = effect.kind === "transfers" ? club.transferBudget : club.wageCap;
	const amount = roundHalfEven(base * share, SCALE);
	return amount === 0 ? [] : [{ ...rest, season, share, amount }];
}

/** All of `effects` in figures, or `null` if one of them does nothing. */
function allFigures(
	effects: readonly Effect[],
	club: ClubNow,
): OfferedEffect[] | null {
	const figures = effects.map((effect) => figuresOf(effect, club));
	return figures.some(({ length }) => length === 0) ? null : figures.flat();
}

/**
 * The last day to keep `promise`, or `null` if its window will not come;
 * `undefined` for one that no window closes.
 */
export function closingOf(
	{ kind }: { readonly kind: Pledge["kind"] | "bet" },
	{ windowCloses }: ClubNow,
) {
	if (kind === "noSignings" || kind === "signStarter") return windowCloses.next;
	return kind === "wagesUnderCap" ? windowCloses.betweenSplits : undefined;
}

/** Whether the window that `option` counts on has already closed. */
export const isLate = ({ effects, later }: OfferedOption, club: ClubNow) =>
	(later && closingOf(later.on, club) === null) ||
	(club.windowCloses.betweenSplits === null &&
		effects.some((effect) => "until" in effect));

function pledgeOf(promise: Commitment, club: ClubNow): Pledge | null {
	const { kind } = promise;
	if (kind !== "place")
		return closingOf(promise, club) === null ? null : { kind };
	const step = club.nextSplit && stepAbove(club.nextSplit);
	return step ? { kind, target: step.target } : null;
}

/** Winning pays `1 - odds` of the stake and losing costs the rest (P5). */
function betOf(
	{ bet, stake }: Extract<NonNullable<Option["later"]>, { bet: BetOn }>,
	club: ClubNow,
): OfferedOption["later"] | null {
	const odds = club.odds[bet];
	if (odds === undefined || odds < FAIR_ODDS.low || odds > FAIR_ODDS.high)
		return null;
	const won = roundHalfEven(stake.share * (SCALE - odds), SCALE);
	const kept = allFigures([{ ...stake, share: won }], club);
	const broken = allFigures([{ ...stake, share: won - stake.share }], club);
	return kept && broken && { on: { kind: "bet", on: bet, odds }, kept, broken };
}

function laterOf(
	later: NonNullable<Option["later"]>,
	club: ClubNow,
): OfferedOption["later"] | null {
	if ("bet" in later) return betOf(later, club);
	const on = pledgeOf(later.promise, club);
	const kept = allFigures(later.kept ?? [], club);
	const broken = allFigures(later.broken ?? [], club);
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

/** The limit of `club` that `effects` go over now, if any (R5). */
export function overLimit(
	effects: readonly OfferedEffect[],
	{ transfersLeft, wageCap, leagueCap }: ClubNow,
) {
	const cost = -movedNow(effects, "transfers");
	if (cost > 0 && cost > transfersLeft) return "transfers";
	const rise = movedNow(effects, "wageCap");
	return rise > 0 && leagueCap !== undefined && wageCap + rise > leagueCap
		? "leagueCap"
		: undefined;
}

/** `option` for `club`, or `null` when it is not possible (S5). */
export function offerOption(
	{ id, effects: raw = [], later: pending }: Option,
	club: ClubNow,
): OfferedOption | null {
	const effects = allFigures(raw, club);
	if (!effects || overLimit(effects, club)) return null;
	if (!pending) return { id, effects };
	const later = laterOf(pending, club);
	return later ? { id, effects, later } : null;
}

/** Whether `option` changes the objective of the split, or stakes it. */
export const needsObjective = ({ effects, later }: OfferedOption) =>
	effects.some(({ kind }) => kind === "target") ||
	later?.on.kind === "place" ||
	(later?.on.kind === "bet" && later.on.on === "final");
