import { leagueFinances } from "../content/league-finances";
import { max } from "../math/int";
import { reject } from "../server/reject";
import type { Rejected } from "./market-answers";
import {
	importsIn,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	residencyIn,
} from "./market-people";
import { squadsOf } from "./market-squads";

// The import slots of a league (plan 17, D6; plan 52, F3; #1619): they count
// the five starters, so whoever would not start takes none. They give way only
// to an AI club that could not play otherwise, on its last day to sign.

/**
 * How many starters over the import slots `club` would have with `player`:
 * zero when he fits. Whoever renews already plays there.
 */
export function importsOver(
	state: MarketState,
	player: MarketPlayer,
	club: string,
) {
	const league = leagueOf(state, club);
	if (
		state.beyondSlots ||
		player.team === club ||
		residencyIn(state, player.id, league) !== "import" ||
		!squadsOf(state).wouldStart(player, club)
	)
		return 0;
	const others = importsIn(state, club, player.role);
	return max(0, others + 1 - leagueFinances(league).importSlots);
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
 * Whether his club would start an import too many once he leaves, as only
 * imports play his position after him.
 */
export function leavesTooMany(state: MarketState, player: MarketPlayer) {
	const { id, team, role } = player;
	const { clubs, matesOf } = squadsOf(state);
	if (team === null || clubs.get(team)?.starters.get(role)?.id !== id)
		return false;
	const league = leagueOf(state, team);
	const mates = matesOf(player);
	return (
		mates.length > 0 &&
		mates.every((mate) => residencyIn(state, mate.id, league) === "import") &&
		importsIn(state, team, role) >= leagueFinances(league).importSlots
	);
}
