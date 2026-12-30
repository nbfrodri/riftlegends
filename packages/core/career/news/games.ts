import { type MatchEndedLine, ROLES, type Role } from "@rift-legends/contracts";
import type { Fact } from "../../server/dispatcher";
import { knownFact, type NewsWeek } from "./read";
import type { PlayerId } from "./story";

// Who played the series of a week, read from their games once for every class.

export const recorded = (week: NewsWeek) =>
	week.facts("competition.seriesRecorded");
export type Recorded = ReturnType<typeof recorded>[number];

/** A player in one game. */
export interface Appearance {
	readonly player: PlayerId;
	readonly club: string;
	readonly role: Role;
	readonly rating: number;
}

/** Everyone in a game, both clubs in lineup order. */
const playedIn = ({ players }: Fact): Appearance[] =>
	(players as readonly MatchEndedLine[]).flatMap(
		({ player, team: club, rating }, index) => {
			const role = ROLES[index % ROLES.length];
			return role ? [{ player: player as PlayerId, club, role, rating }] : [];
		},
	);

/**
 * Who played the last game of `club` until the week ends, in lineup order;
 * nobody if it has none.
 */
export function lastFive(week: NewsWeek, club: string): PlayerId[] {
	const end = week.end ?? Number.MAX_SAFE_INTEGER;
	const series = week.lastSeries(club, end);
	const last = series && knownFact(series.fact);
	if (last?.type !== "competition.seriesRecorded") return [];
	return week
		.gamesBefore(last.position, 1)
		.flatMap(playedIn)
		.flatMap((line) => (line.club === club ? [line.player] : []));
}

const known = new WeakMap<NewsWeek, Map<number, readonly Appearance[]>>();

/** Everyone in each game of `series`; nobody if one of them is missing. */
export function appearancesIn(week: NewsWeek, series: Recorded) {
	const { position, score } = series;
	const read = known.get(week) ?? new Map<number, readonly Appearance[]>();
	known.set(week, read);
	const count = score[0] + score[1];
	const games = () => week.gamesBefore(position, count);
	const lines = read.get(position) ?? whole(games(), count);
	read.set(position, lines);
	return lines;
}

const whole = (games: readonly Fact[], count: number) =>
	games.length === count ? games.flatMap(playedIn) : [];
