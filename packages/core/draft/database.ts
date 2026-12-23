import {
	type AiContent,
	type ContentDatabase,
	type ContentSet,
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffMember,
} from "@rift-legends/contracts";
import { knownPositions } from "../players/roles";
import { QueryRejection } from "../server/dispatcher";
import { POSITION_WEIGHTS, positionLevel } from "../staff/level";
import { aiPositions } from "../staff/positions";
import { championPool, namedContent } from "./options";
import { attributeMeans, roleAverages } from "./role-averages";
import type { SeriesState } from "./series";

type Player = AiContent["players"][number];
type RosterPlayer = Omit<Player, "team"> & { team: string | null };
type RosterStaff = Omit<StaffMember, "team"> & { team: string | null };

/** Everyone after the moves of a career, for the groups that had one. */
export interface RosterView {
	readonly players?: readonly RosterPlayer[];
	readonly staff?: readonly RosterStaff[];
}

function staffView(
	staff: readonly RosterStaff[],
	teams: ContentDatabase["teams"],
): NonNullable<ContentDatabase["staff"]> {
	return {
		members: staff.map((member) => ({
			...member,
			levels: Object.fromEntries(
				STAFF_ROLES.map((role) => [
					role,
					positionLevel(member.attributes, role),
				]),
			) as Record<(typeof STAFF_ROLES)[number], number>,
		})),
		averages: Object.fromEntries(
			STAFF_ROLES.flatMap((role) => {
				const group = staff
					.filter((m) => m.knownRole.role === role)
					.map((m) => m.attributes);
				return group.length
					? [[role, attributeMeans(STAFF_ATTRIBUTES, group)]]
					: [];
			}),
		),
		weights: POSITION_WEIGHTS,
		positions: Object.fromEntries(
			teams.map(({ id }) => [
				id,
				aiPositions(staff.filter((member) => member.team === id)).positions,
			]),
		),
	};
}

/**
 * The `content.database` query (#443): every team and every player of the
 * named content set (subs included), or of the session's current content,
 * and the averages of each role (#865).
 */
export const viewDatabase = (
	state: SeriesState,
	params: { content?: ContentSet | undefined } = {},
	roster?: RosterView,
): ContentDatabase | QueryRejection => {
	const set = namedContent(state, params);
	if (set instanceof QueryRejection) return set;
	const rated = new Map(set.match?.players.map((p) => [p.id, p]));
	const teams = (set.match?.teams ?? []).map(
		({ id, name, short, league, seed, coach }) => ({
			id,
			name,
			...(short && { short }),
			// The content has the top leagues only, each its own region, as in
			// the competition. Second divisions (plan 11) will name the region
			// of their top league here.
			...(league && { league, region: league }),
			seed,
			coach,
		}),
	);
	const players = (roster?.players ?? set.content?.players ?? []).flatMap(
		({
			id,
			team,
			role,
			roles,
			handle,
			nationality,
			birthDate,
			estimated,
			level,
			sub,
			...picks
		}) => {
			const match = rated.get(id);
			return match
				? [
						{
							id,
							team,
							role,
							handle,
							...(nationality && { nationality }),
							...(birthDate && { birthDate }),
							level,
							positions: knownPositions({ role, roles }),
							sub: sub ?? false,
							attributes: match.attributes,
							...(estimated && { estimated }),
							pool: championPool(picks, match.mastery),
						},
					]
				: [];
		},
	);
	const staff = roster?.staff ?? set.match?.staff;
	return {
		teams,
		players,
		...(staff && { staff: staffView(staff, teams) }),
		averages: roleAverages(players, teams),
	};
};
