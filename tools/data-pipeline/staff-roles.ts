import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { StaffMember } from "@rift-legends/contracts/staff";
import { buildBirthDates } from "./birthdate.ts";
import type { CargoRow } from "./client.ts";
import { internationalLeagues, notFinal } from "./history.ts";
import { buildNationalities } from "./nationality.ts";
import { groupBy, idResolver, roleOf } from "./normalization.ts";
import { compare, teamKey } from "./queries.ts";

// Plan 29, D1–D2: who is on each real staff. The snapshot lists the coaches
// of each roster; Leaguepedia's roster changes give the concrete role, the
// first year on a staff and, with the tournament results, the titles. Only
// these derived facts are kept: no role labels, links or legal names (D4).

export type KnownRole = StaffMember["knownRole"];

/** What the snapshot gives of the staff: its rosters and their dates. */
export type StaffSnapshot = Pick<
	RealSnapshot,
	"league" | "tournaments" | "teams" | "rosters"
>;

/** One person on a real staff, as `staff-roles.json` keeps it. */
export interface StaffSource {
	id: string;
	name: string;
	team: string;
	/** Place in the roster of Leaguepedia; `unlisted` when it does not say. */
	order: number;
	/** The concrete role Leaguepedia gives, if it gives one. */
	role?: KnownRole;
	/** First year on any staff. */
	since?: number;
	/** League playoffs won, as a player or on a staff. */
	titles: number;
	internationalTitles: number;
	nationality?: string;
	birthDate?: string;
}

/** The rows of the four queries of `acquireStaff`. */
export interface StaffRows {
	/** Coaches of each roster with their place: `Page`, `Link`, `Order`. */
	order: readonly CargoRow[];
	/** Roster changes: `Link`, `Team`, `Date`, `Direction`, `Role`. */
	changes: readonly CargoRow[];
	/** Tournaments won: `Link`, `Page`, `League`. */
	titles: readonly CargoRow[];
	/** The players' query of the nationalities. */
	people: readonly CargoRow[];
}

/** Staff without a place in the roster go after those with one. */
const unlisted = 100;

const HEAD_COACH = /^(interim )?head coach$/i;
const ASSISTANT = /^(assistant (head )?coach|strategic coach)$/i;
const ANALYST = /(^|\s)analyst$|^data coach$/i;
const PSYCHOLOGIST = /psycholog|^mental coach$/i;

/**
 * The concrete role of a Leaguepedia label such as `Head Coach/Support` or
 * `Positional Coach/Bot`. A plain `Coach`, or a positional coach without a
 * lane, says nothing concrete.
 */
export function knownRole(
	label: string | null | undefined,
): KnownRole | undefined {
	const parts = (label ?? "").split("/").map((part) => part.trim());
	const has = (pattern: RegExp) => parts.some((part) => pattern.test(part));
	if (has(HEAD_COACH)) return { role: "headCoach" };
	if (has(ASSISTANT)) return { role: "assistantCoach" };
	// `Jungle Coach`, or `Positional Coach` with the lane as another part.
	const position =
		parts
			.map((part) => roleOf(/^(\w+) coach$/i.exec(part)?.[1]))
			.find((lane) => lane !== undefined) ??
		(has(/^positional coach$/i)
			? parts.map(roleOf).find((lane) => lane !== undefined)
			: undefined);
	if (position) return { role: "positionalCoach", position };
	if (has(ANALYST)) return { role: "analyst" };
	if (has(PSYCHOLOGIST)) return { role: "psychologist" };
	return undefined;
}

const onStaff = (label: string | null | undefined) =>
	/coach|analyst|psycholog/i.test(label ?? "");

/** Each person once, on the team of their latest roster with coaches. */
function latestStaffs(snapshots: readonly StaffSnapshot[]) {
	const people = new Map<
		string,
		{
			name: string;
			team: string;
			tournament: string;
			start: string;
			/** Last day of that tournament, if known: later roles do not count. */
			end: string | undefined;
		}
	>();
	for (const snapshot of snapshots) {
		const starts = new Map(
			snapshot.tournaments.map((row) => [row.id, row.startsOn ?? ""]),
		);
		const ends = new Map(
			snapshot.tournaments.map((row) => [row.id, row.endsOn]),
		);
		const latest = new Map<string, StaffSnapshot["rosters"][number]>();
		for (const roster of snapshot.rosters) {
			if (!roster.coaches.length) continue;
			const previous = latest.get(roster.team);
			const later = (a: string, b: string) =>
				compare(starts.get(a) ?? "", starts.get(b) ?? "") || compare(a, b);
			if (!previous || later(roster.tournament, previous.tournament) > 0)
				latest.set(roster.team, roster);
		}
		for (const [team, roster] of latest) {
			const start = starts.get(roster.tournament) ?? "";
			for (const coach of roster.coaches) {
				const kept = people.get(coach.id);
				if (
					kept &&
					(compare(kept.start, start) || compare(team, kept.team)) > 0
				)
					continue;
				people.set(coach.id, {
					name: coach.name,
					team,
					tournament: roster.tournament,
					start,
					end: ends.get(roster.tournament),
				});
			}
		}
	}
	return people;
}

export function buildStaffSources(
	snapshots: readonly StaffSnapshot[],
	rows: StaffRows,
): StaffSource[] {
	const people = latestStaffs(snapshots);
	const resolve = idResolver(people.keys());
	const idOf = (row: CargoRow) => (row.Link ? resolve(row.Link) : undefined);
	const names = new Map(
		snapshots.flatMap((snapshot) =>
			snapshot.teams.flatMap((team) => [
				[teamKey(team.id), team.id],
				[teamKey(team.name), team.id],
			]),
		),
	);

	const order = new Map<string, number>();
	for (const row of rows.order) {
		const id = idOf(row);
		if (id && people.get(id)?.tournament === row.Page)
			order.set(id, Number(row.Order) || unlisted);
	}

	const changes = groupBy(
		[...rows.changes].sort((a, b) =>
			compare(`${a.Date}\u0000${a.Role}`, `${b.Date}\u0000${b.Role}`),
		),
		(row) => idOf(row) ?? "",
	);
	const titles = new Map<string, Set<string>>();
	for (const row of rows.titles) {
		const id = idOf(row);
		if (!id || !row.Page || notFinal.test(row.Page)) continue;
		const won = titles.get(id) ?? new Set<string>();
		won.add(`${row.League ?? ""}\u0000${row.Page}`);
		titles.set(id, won);
	}
	const countries = new Map(
		buildNationalities(rows.people, people.keys()).players.map((row) => [
			row.id,
			row.country,
		]),
	);
	const births = new Map(
		buildBirthDates(rows.people, people.keys()).map((row) => [
			row.id,
			row.birthDate,
		]),
	);

	return [...people]
		.map(([id, { name, team, end }]): StaffSource => {
			const own = changes.get(id) ?? [];
			const joins = own.filter((row) => row.Direction === "Join");
			const role = knownRole(
				joins
					.filter(
						(row) =>
							names.get(teamKey(row.Team ?? "")) === team &&
							(!end || (row.Date ?? "").slice(0, 10) <= end),
					)
					.at(-1)?.Role,
			);
			const first = joins.find((row) => onStaff(row.Role))?.Date;
			const won = [...(titles.get(id) ?? [])];
			const international = won.filter((entry) =>
				internationalLeagues.some((league) =>
					entry.startsWith(`${league}\u0000`),
				),
			).length;
			const nationality = countries.get(id);
			const birthDate = births.get(id);
			return {
				id,
				name,
				team,
				order: order.get(id) ?? unlisted,
				...(role && { role }),
				...(first && { since: Number(first.slice(0, 4)) }),
				titles: won.length - international,
				internationalTitles: international,
				...(nationality && { nationality }),
				...(birthDate && { birthDate }),
			};
		})
		.sort(
			(a, b) =>
				compare(a.team, b.team) || a.order - b.order || compare(a.id, b.id),
		);
}
