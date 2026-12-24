import type { MarketAppraisal, marketQueries } from "@rift-legends/contracts";
import type { z } from "zod";
import { honoursBonus } from "../market/factors";
import { playerReasons, staffReasons } from "../market/value-reasons";
import { positionLevel } from "../staff/level";
import type { CareerState } from "./career";
import { analystOf, viewedMarket } from "./market-appraisal";
import {
	leagueValuing,
	type MarketState,
	playerIn,
	playsIn,
} from "./market-people";
import { valuationIn } from "./market-value";
import { recentHonours } from "./recent-honours";
import { staffIn, valuedAs } from "./staff-people";

// The `market.appraisal` query (plan 30, U6; #1677).

type Person = z.infer<(typeof marketQueries)["market.appraisal"]>;

function reasonsOf(state: MarketState, person: Person) {
	if ("staff" in person) {
		const member = staffIn(state, person.staff);
		if (!member || !playsIn(state, member)) return null;
		const { position, league } = valuedAs(state, member);
		const post = position ?? member.knownRole.role;
		return staffReasons({
			level: positionLevel(member.attributes, post),
			league,
			post,
		});
	}
	const player = playerIn(state, person.player);
	if (!player || !playsIn(state, player)) return null;
	const league = leagueValuing(state, player, state.career.team);
	const { parts } = valuationIn(state, player, league);
	const { base, age } = parts;
	const won = honoursBonus(recentHonours(state, player.id));
	return playerReasons({ base, age, ...won, level: player.level, league });
}

export function marketAppraisal(
	state: CareerState,
	person: Person,
): MarketAppraisal | null {
	const market = viewedMarket(state);
	const reasons = market && reasonsOf(market, person);
	return market && reasons
		? { by: analystOf(market)?.person ?? null, reasons: [...reasons] }
		: null;
}
