import { type Residency, SEASONS_TO_RESIDE } from "@rift-legends/contracts";
import { daysInYear, stageDays } from "../competition/calendar-windows";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import { leagueFinances } from "../content/league-finances";
import { leagueOfCountry } from "../content/region-countries";
import { min } from "../math/int";
import type { Move } from "./history";
import type { MarketState } from "./market-people";

// Who takes an import slot (plan 17, D6; plan 52, S1 to S8; #2046). It is the
// only place that says it, for the limits, the players, the AI and the views.
// The seasons in a region are never saved: they come from the players' moves,
// which are facts of the career.

type ClubMove = Pick<Move, "year" | "day" | "to">;
/**
 * Every change of club of each player in the career, in order: the fold of its
 * facts, never written to the save.
 */
export type ClubMoves = ReadonlyMap<string, readonly ClubMove[]>;

/** The moves once `moves` happened too: the same map if no player changed club. */
export function foldClubMoves(
	known: ClubMoves,
	moves: readonly Move[],
): ClubMoves {
	const next = new Map(known);
	let changed = false;
	for (const { kind, person, from, to, year, day } of moves) {
		if (kind !== "player" || person === null || from === to) continue;
		next.set(person, [...(next.get(person) ?? []), { year, day, to }]);
		changed = true;
	}
	return changed ? next : known;
}

/** A player as the career's content has him: where he started and is from. */
const startOf = ({ career }: MarketState, id: string) =>
	career.content.content.players.find((player) => player.id === id);

/** The team where a player or someone of the staff started the career. */
export function homeOf(state: MarketState, id: string) {
	const start =
		startOf(state, id) ??
		state.career.content.match.staff?.find((person) => person.id === id);
	return start && state.season.graph.teams.get(start.team);
}

/** The first day `league` plays in `year`: whoever signs before is there all of it. */
const firstDay = (
	{ season }: MarketState,
	league: string | undefined,
	year: number,
) =>
	(season.formats.find(({ id }) => id === league)?.stages ?? [])
		.map(({ window }) => stageDays(window, year).startDay)
		.reduce(min, daysInYear(year));

/**
 * The full seasons in a row that a player who started at `home` has played in
 * the leagues of a region, and the one in which they made him a resident.
 */
function seasonsIn(
	state: MarketState,
	region: readonly string[],
	home: string | null,
	moves: readonly ClubMove[],
) {
	const { career, season } = state;
	const leagueOf = (club: string | null) =>
		club === null ? undefined : season.graph.teams.get(club)?.competition;
	const isInside = (club: string | null | undefined) =>
		region.some((league) => league === leagueOf(club ?? null));
	const isAbroad = (club: string | null) => club !== null && !isInside(club);
	let club = home;
	let seasons = 0;
	let since: number | null = null;
	const first = career.content.season ?? FICTIONAL_YEAR;
	for (let year = first; year <= season.year; year++) {
		const own = moves.filter((move) => move.year === year);
		const clubs = [club, ...own.map(({ to }) => to)];
		const firstLate = own.findIndex(
			({ day, to }, i) =>
				day >= firstDay(state, leagueOf(to ?? clubs[i] ?? null), year),
		);
		// Those he was in from the first day of the season on.
		const played = clubs.slice(firstLate < 0 ? own.length : firstLate);
		const isOver = year < season.year;
		const wasIdle = isOver && played.every((other) => other === null);
		if (wasIdle || clubs.some(isAbroad)) {
			seasons = 0;
			since = null;
		}
		// Part of a season does not count, but breaks nothing (S3).
		if (
			isOver &&
			isInside(played[0]) &&
			isInside(played.at(-1)) &&
			!played.some(isAbroad)
		)
			seasons++;
		if (seasons >= SEASONS_TO_RESIDE) since ??= year + 1;
		club = clubs.at(-1) ?? null;
	}
	return { seasons, since };
}

/** What the player `id` is in `league`, and since when or for how long. */
export function residencyOf(
	state: MarketState,
	id: string,
	league: string,
): Residency {
	const { residentFrom } = leagueFinances(league);
	const start = startOf(state, id);
	const home = homeOf(state, id)?.competition;
	const country = start?.nationality && leagueOfCountry(start.nationality);
	if (home === league || residentFrom.some((from) => from === country))
		return { status: "local" };
	if (residentFrom.some((from) => from === home))
		return { status: "resident", since: null };
	const moves = state.career.clubMoves.get(id) ?? [];
	const { seasons, since } = moves.length
		? seasonsIn(state, residentFrom, start?.team ?? null, moves)
		: { seasons: 0, since: null };
	return since === null
		? { status: "import", seasonsLeft: SEASONS_TO_RESIDE - seasons }
		: { status: "resident", since };
}

/** Whether `id` takes an import slot in `league`, and if not, why. */
export const residencyIn = (...player: Parameters<typeof residencyOf>) =>
	residencyOf(...player).status;
