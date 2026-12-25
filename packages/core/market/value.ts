import {
	MARKET_VALUE,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	type Role,
} from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { clamp, min, roundHalfEven } from "../math/int";
import { agePeak } from "../players/age";
import {
	applyChange,
	CEILING_SPAN,
	type Development,
	developPlayer,
	POINT,
} from "../players/development";
import { levelAfter } from "../players/level";
import {
	baseValue,
	honoursBonus,
	leagueFactor,
	limited,
	type MarketValue,
	type RecentHonours,
	times,
} from "./factors";

// Plan 30 §8 (V1–V10): what a player is worth today, in whole dollars. Pure
// and without dice. The age enters through the level the plan 16 curve
// expects over the next two preseasons, own hidden peak included, so a young
// player who still improves is worth more than his level of today.

export interface PlayerValueInput extends RecentHonours {
	readonly id: string;
	readonly role: Role;
	/** Whole years today (`developmentAge`). */
	readonly age: number;
	readonly attributes: Readonly<Record<PlayerAttribute, number>>;
	readonly remainders: Readonly<Partial<Record<PlayerAttribute, number>>>;
	readonly level: number;
	/** Id of the player's league, which sets the factor by what it pays. */
	readonly league: string;
	/**
	 * Mean role rating of the last 10 official series and the median of the
	 * role and league, in hundredths of a point (#348); null without series.
	 */
	readonly form: { readonly rating: number; readonly median: number } | null;
}

export type PlayerValuePart =
	"base" | "age" | "league" | "role" | "form" | "titles" | "awards" | "limit";

const PROJECTED_LEVELS = 3;

/**
 * The attributes after the second projected year. A rise slows down near 100
 * by the hundredths reached, not by the whole points shown as the career
 * does: there, showing a point a year earlier slows the next rise at once,
 * and a better prospect could end below a worse one (#1925).
 */
function secondYearAttributes(first: Development, second: Development) {
	const attributes = { ...second.attributes };
	for (const key of PLAYER_ATTRIBUTES) {
		const cause = second.causes[key];
		if (!cause || cause.age <= 0) continue;
		const value = first.attributes[key];
		const remainder = first.remainders[key] ?? 0;
		const room = POINT * POINT - (value * POINT + remainder);
		const span = CEILING_SPAN * POINT;
		const rise = roundHalfEven(
			(cause.age + cause.workEthic) * min(span, room),
			span,
		);
		attributes[key] = applyChange(value, remainder, rise).value;
	}
	return attributes;
}

/**
 * Mean of today's level and the next two years', in fixed point. Each year's
 * level comes from all the change since today, rounded once: rounding year by
 * year, as the career does, could put a better prospect up to a third of a
 * level below a worse one, tens of thousands of dollars.
 */
function expectedLevel(input: PlayerValueInput, peak: number): number {
	const { role, age, level } = input;
	const yearly = { role, peak, trained: 0 };
	const first = developPlayer({ ...input, ...yearly });
	const second = developPlayer({ ...first, ...yearly, age: age + 1 });
	const levelWith = (attributes: Development["attributes"]) =>
		levelAfter(role, level, input.attributes, attributes);
	const total =
		level +
		levelWith(first.attributes) +
		levelWith(secondYearAttributes(first, second));
	return roundHalfEven(total * SCALE, PROJECTED_LEVELS);
}

const formShare = (form: PlayerValueInput["form"]) =>
	form
		? clamp(form.rating - form.median, -MARKET_VALUE.form, MARKET_VALUE.form)
		: 0;

/**
 * `base(expected level) × league × role × (1 + form + titles + awards)`, with
 * the breakdown as the difference each step makes, so the parts add up to the
 * value (V6). The contract years do not count (P7).
 */
export function playerValueAtPeak(
	input: PlayerValueInput,
	peak: number,
): MarketValue<PlayerValuePart> {
	const league = leagueFactor(input.league);
	const bonus = honoursBonus(input);
	const form = formShare(input.form);
	const today = baseValue(input.level * SCALE);
	const expected = baseValue(expectedLevel(input, peak));
	const inLeague = times(expected, league);
	const inRole = times(inLeague, MARKET_VALUE.role[input.role]);
	const inForm = times(inRole, SCALE + form);
	const withTitles = times(inRole, SCALE + form + bonus.titles);
	const withAwards = times(inRole, SCALE + form + bonus.titles + bonus.awards);
	const { value, limit } = limited(withAwards);
	return {
		value,
		parts: {
			base: today,
			age: expected - today,
			league: inLeague - expected,
			role: inRole - inLeague,
			form: inForm - inRole,
			titles: withTitles - inForm,
			awards: withAwards - withTitles,
			limit,
		},
	};
}

/** The value in a career, with the player's own hidden peak. */
export const playerMarketValue = (
	input: PlayerValueInput,
	careerSeed: number,
) => playerValueAtPeak(input, agePeak(careerSeed, input.id));
