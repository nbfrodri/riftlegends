import {
	type HistoryPerson,
	type HistoryPlayer,
	type RealHonours,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import { aiPositions } from "../staff/positions";
import { byId, groupBy } from "./awards";
import type { Career } from "./career";
import { coachAfter, type Move, type SplitRoster } from "./history";

// Who the history names (plan 27, §3.5; #1722): players by the name they have
// or had, and who coached a club at each moment.

/** An id is a handle, with a mark after `~` if somebody else has it too. */
const handleIn = (id: string) => id.replace(/~.*$/, "");

/** Names whoever is, or was, in one of `contents`; the first one counts. */
export function namesOf(...contents: readonly SeasonContent[]) {
	const names = new Map<string, string>();
	const roles = new Map<string, Role>();
	for (const { content, match } of contents) {
		for (const { id, handle, role } of content.players) {
			if (!names.has(id)) names.set(id, handle);
			if (!roles.has(id)) roles.set(id, role);
		}
		for (const { id, name } of match.staff ?? [])
			if (!names.has(id)) names.set(id, name);
	}
	return {
		person: (id: string) => ({ id, handle: names.get(id) ?? handleIn(id) }),
		roleOf: (id: string) => roles.get(id) ?? null,
	};
}
export type Names = ReturnType<typeof namesOf>;

export const careerNames = ({ season, content }: Career) =>
	namesOf(...(season.season ? [season.season.content] : []), content);

/** Who `team` started the career with. */
export function openingSquad({ content }: Career, team: string) {
	const staff = (content.match.staff ?? []).filter((m) => m.team === team);
	return {
		players: content.content.players
			.filter((player) => player.team === team)
			.map(({ id }) => id),
		coach: aiPositions(staff).positions.headCoach ?? null,
	};
}

/** The head coach of `team` just before each position of the facts. */
export function coachesOf(
	career: Career,
	names: Names,
	team: string,
	moves: readonly Move[],
) {
	const { coach: first } = openingSquad(career, team);
	const { match } = career.content;
	// A content without staff only has the coach's name.
	const only = match.staff
		? undefined
		: match.teams.find(({ id }) => id === team)?.coach?.name;
	const named = (coach: string | null): HistoryPerson | null => {
		if (coach !== null) return names.person(coach);
		return only === undefined ? null : { id: null, handle: only };
	};
	return (position: number) =>
		named(
			moves
				.filter((move) => move.position < position)
				.reduce<string | null>(
					(coach, move) => coachAfter(coach, team, move),
					first,
				),
		);
}

/** By role, who has none last, and then who played most. */
const byRole = (a: HistoryPlayer, b: HistoryPlayer) =>
	placeOf(a.role) - placeOf(b.role) ||
	(b.games ?? 0) - (a.games ?? 0) ||
	byId(a.id, b.id);
const placeOf = (role: Role | null) =>
	role === null ? ROLES.length : ROLES.indexOf(role);

/** What each player of `rosters` did in all, in the role they played most. */
export function squadOf(
	rosters: readonly SplitRoster[],
	{ person }: Names,
): HistoryPlayer[] {
	const players = [...groupBy(rosters, ({ player }) => player)].map(
		([id, rows]) => {
			const played = ROLES.map((role) => ({
				role,
				games: rows
					.filter((row) => row.role === role)
					.reduce((sum, { games }) => sum + games, 0),
			}));
			const [main] = played.sort((a, b) => b.games - a.games);
			return {
				...person(id),
				role: main?.role ?? null,
				games: rows.reduce((sum, { games }) => sum + games, 0),
				best: rows.reduce((sum, { best }) => sum + best, 0),
			};
		},
	);
	return players.sort(byRole);
}

/** Who played most in each role. */
export const fiveOf = (squad: readonly HistoryPlayer[]) =>
	ROLES.flatMap((role) => squad.find((player) => player.role === role) ?? []);

/**
 * Those of the real honours that `was` picks, whose games are not kept: in
 * each role, the starters of `year` go first.
 */
export function realSquad(
	players: RealHonours["players"],
	{ person, roleOf }: Names,
	year: number,
	was: (player: RealHonours["players"][number]) => boolean,
): HistoryPlayer[] {
	const starters = new Set(
		players
			.filter(({ starterYears }) => starterYears.includes(year))
			.map(({ player }) => player),
	);
	const isStarter = ({ id }: HistoryPlayer) => Number(starters.has(id));
	return players
		.filter(was)
		.map(
			({ player }): HistoryPlayer => ({
				...person(player),
				role: roleOf(player),
				games: null,
				best: null,
			}),
		)
		.sort(
			(a, b) =>
				placeOf(a.role) - placeOf(b.role) ||
				isStarter(b) - isStarter(a) ||
				byRole(a, b),
		);
}
