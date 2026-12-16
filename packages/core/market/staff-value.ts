import {
	MARKET_VALUE,
	type StaffMember,
	type StaffRole,
} from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { positionLevel } from "../staff/level";
import {
	baseValue,
	leagueFactor,
	limited,
	type MarketValue,
	type Titles,
	times,
	titlesBonus,
} from "./factors";

// Plan 30 §8.2 (T6): the staff value comes from the level in the position
// held, or in the known role without one, the factor of that position, the
// league and the titles. No age projection: the staff has no physical
// decline (plan 29, E1).

export interface StaffValueInput {
	readonly member: Pick<StaffMember, "attributes" | "knownRole">;
	/** The position held; null values the person by the known role. */
	readonly position: StaffRole | null;
	/** Level of the team's league, 0 to 10,000 (plan 14 §6). */
	readonly leagueLevel: number;
	readonly titles: Titles;
}

export type StaffValuePart =
	| "base"
	| "position"
	| "league"
	| "titles"
	| "limit";

export function staffMarketValue(
	input: StaffValueInput,
): MarketValue<StaffValuePart> {
	const position = input.position ?? input.member.knownRole.role;
	const league = leagueFactor(input.leagueLevel);
	const bonus = titlesBonus(input.titles);
	const base = baseValue(
		positionLevel(input.member.attributes, position) * SCALE,
	);
	const inPosition = times(base, MARKET_VALUE.staffPosition[position]);
	const inLeague = times(inPosition, league);
	const withTitles = times(inLeague, SCALE + bonus);
	const { value, limit } = limited(withTitles);
	return {
		value,
		parts: {
			base,
			position: inPosition - base,
			league: inLeague - inPosition,
			titles: withTitles - inLeague,
			limit,
		},
	};
}
