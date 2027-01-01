import {
	type HistoryPerson,
	type HistoryPlayer,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import type { PastTitle } from "@rift-legends/contracts/real-past-titles";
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
	for (const { content, match } of contents) {
		for (const { id, handle } of content.players)
			if (!names.has(id)) names.set(id, handle);
		for (const { id, name } of match.staff ?? [])
			if (!names.has(id)) names.set(id, name);
	}
	return {
		person: (id: string) => ({ id, handle: names.get(id) ?? handleIn(id) }),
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

type RealSquad = PastTitle["champion"]["squad"];

/** Whoever played a real title, by the name and with the role of then (R5). */
export const realSquad = (squad: RealSquad) =>
	squad.map(
		([id, handle, role, games]): HistoryPlayer => ({
			...{ id, handle, role, games },
			best: null,
		}),
	);

/** Who played most in each role in all of `squads`. */
export function realFive(squads: readonly RealSquad[]): HistoryPlayer[] {
	const players = [
		...groupBy(squads.flatMap(realSquad), ({ id }) => id).values(),
	].flatMap((own) => {
		const [main] = [...own].sort((a, b) => (b.games ?? 0) - (a.games ?? 0));
		const games = own.reduce((sum, { games }) => sum + (games ?? 0), 0);
		return main ? [{ ...main, games }] : [];
	});
	return fiveOf(players.sort(byRole));
}
