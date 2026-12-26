import type { MarketOverview } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import { rosterLock } from "../market/windows";
import { postCount } from "../staff/positions";
import type { CareerState } from "./career";
import { clubMarket, limitsView } from "./market-appraisal";
import { clubFinances } from "./market-budget";
import {
	internationalsOf,
	nextOpening,
	seasonWindows,
	windowsOf,
} from "./market-calendar";
import { importsIn, leagueOf, type MarketState } from "./market-people";
import { importPlayers } from "./residency-news";
import { teamPositions } from "./staff";

/** The window of the user's league today (W1, W2). */
function windowNow({ career, season, day }: MarketState) {
	const open = windowsOf(seasonWindows(season), season, career.team).find(
		({ openDay, closeDay }) => openDay <= day && day <= closeDay,
	);
	return open
		? ({ status: "open", closes: open.closeDay } as const)
		: ({
				status: "closed",
				opens: nextOpening(
					season,
					leagueOf({ career, season, day }, career.team),
					day,
				),
			} as const);
}

/** The `market.overview` query: the market's header (Q3). */
export function marketOverview(state: CareerState): MarketOverview | null {
	const market = clubMarket(state);
	const club = market && clubFinances(market, market.career.team);
	if (!market || !club) return null;
	const { career, season, day } = market;
	const { team } = career;
	const rules = leagueFinances(leagueOf(market, team));
	const lock = rosterLock({
		team,
		day,
		rules,
		internationals: internationalsOf(season),
	});
	return {
		window: windowNow(market),
		lockedBy: lock?.competition ?? null,
		limits: limitsView(market, limitsLeft(club)),
		imports: { starters: importsIn(market, team), max: rules.importSlots },
		importPlayers: importPlayers(market, team),
		posts: postCount(teamPositions(career, team)),
	};
}
