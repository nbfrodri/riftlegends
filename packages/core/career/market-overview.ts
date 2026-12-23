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
import {
	leagueOf,
	type MarketState,
	residencyIn,
	startersOf,
} from "./market-people";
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

/** How many of the five starters of `team` take an import slot (D6). */
const importsIn = (state: MarketState, team: string) =>
	startersOf(state, team).filter(
		({ id }) => residencyIn(state, id, leagueOf(state, team)) === "import",
	).length;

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
		posts: postCount(teamPositions(career, team)),
	};
}
