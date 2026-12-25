import type { Role } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { max } from "../math/int";
import { reject } from "../server/reject";
import type { Rejected } from "./market-answers";
import {
	importsIn,
	leagueOf,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { squadsOf } from "./market-squads";
import { residencyIn } from "./residency";

// The import slots of a league (plan 17, D6; plan 52, F3; #1619): they count
// the five starters, so whoever would not start takes none. They give way only
// to an AI club that could not play otherwise, on its last day to sign.

/** Whether an import starts for `club` as `role`. */
const startsImport = (state: MarketState, club: string, role: Role) =>
	importsIn(state, club) > importsIn(state, club, role);

/** What `player` does to the import slots of `club`: on the bench, nothing. */
export function importSlotOf(
	state: MarketState,
	player: MarketPlayer,
	club: string,
) {
	if (
		residencyIn(state, player.id, leagueOf(state, club)) !== "import" ||
		!squadsOf(state).wouldStart(player, club)
	)
		return null;
	return player.team !== club && startsImport(state, club, player.role)
		? "replaces"
		: "takes";
}

/**
 * How many starters over the slots of its league `club` would have with an
 * import for `role`, unless he plays instead of another: a club already over
 * them gets no worse.
 */
function overWith(state: MarketState, club: string, role: Role) {
	const league = leagueOf(state, club);
	const others = importsIn(state, club, role);
	return startsImport(state, club, role)
		? 0
		: max(0, others + 1 - leagueFinances(league).importSlots);
}

/**
 * How many starters over the import slots `club` would have with `player`:
 * zero when he fits. Whoever renews already plays there.
 */
export function importsOver(
	state: MarketState,
	player: MarketPlayer,
	club: string,
) {
	return state.beyondSlots ||
		player.team === club ||
		importSlotOf(state, player, club) !== "takes"
		? 0
		: overWith(state, club, player.role);
}

/** Why `club` cannot sign `player` by its league's import slots, if so. */
export function importRefusal(
	state: MarketState,
	player: MarketPlayer,
	club: string,
): Rejected | null {
	const by = importsOver(state, player, club);
	return by ? reject("league-rule", { rule: "importSlots", by }) : null;
}

/**
 * Why his club cannot let `player` go, if so: whoever starts instead of him
 * would be an import too many.
 */
export function departureRefusal(
	state: MarketState,
	player: MarketPlayer,
): Rejected | null {
	const next = squadsOf(state).successorOf(player);
	if (!next?.team) return null;
	const league = leagueOf(state, next.team);
	if (residencyIn(state, next.id, league) !== "import") return null;
	const by = overWith(state, next.team, next.role);
	return by ? reject("league-rule", { rule: "importSlots", by }) : null;
}
