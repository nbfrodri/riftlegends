import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	type LeagueMemberExceptions,
	leagueTeamIds,
} from "./league-members.ts";
import { type ApiTeam, matchTeam, type SnapshotTeam } from "./logos.ts";

type Role = NonNullable<RealSnapshot["seasonPlayers"][number]["role"]>;

/** Case, diacritics and edge or repeated spaces do not tell two handles apart. */
export const handleKey = (player: string | { handle: string }) =>
	(typeof player === "string" ? player : player.handle)
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();

const apiRoles: Readonly<Record<string, Role>> = {
	top: "top",
	jungle: "jungle",
	mid: "mid",
	bottom: "bot",
	support: "support",
};

/**
 * Who lolesports lists at a position of a team: handles as written, empty
 * when the team has no unambiguous match there. Only the position of the
 * player comes from here; attributes and stats stay with Leaguepedia.
 */
export type OfficialStarters = (team: SnapshotTeam, role: Role) => string[];

export const noOfficialStarters: OfficialStarters = () => [];

export function officialStarters(
	apiTeams: readonly ApiTeam[],
): OfficialStarters {
	return (team, role) => {
		const match = matchTeam(team, apiTeams);
		return typeof match === "string"
			? []
			: match.players
					.filter((player) => player.role && apiRoles[player.role] === role)
					.map(({ handle }) => handle);
	};
}

const snapshotTeam = (
	snapshot: RealSnapshot,
	team: RealSnapshot["teams"][number],
): SnapshotTeam => ({
	id: team.id,
	name: team.name,
	short: team.short,
	league: snapshot.league.id,
});

export function snapshotTeamById(snapshot: RealSnapshot, id: string) {
	const team = snapshot.teams.find((row) => row.id === id);
	if (!team) throw new Error(`Unknown team: ${id}`);
	return snapshotTeam(snapshot, team);
}

/**
 * Tiebreak: when a team has several players for a position and exactly one of
 * them is on the lolesports roster of that position (the others are no longer
 * on the team page), that one becomes the non-sub and the others subs.
 * Ambiguous handles are never guessed: `club-starters.ts` then says who starts.
 */
export function preferOfficialStarters(
	snapshots: readonly RealSnapshot[],
	apiTeams: readonly ApiTeam[],
	exceptions?: LeagueMemberExceptions,
) {
	const official = officialStarters(apiTeams);
	/** The rows of a position with their new flags; none if nothing is known. */
	const flagged = (
		snapshot: RealSnapshot,
		team: RealSnapshot["teams"][number],
		role: Role,
	) => {
		const candidates = snapshot.seasonPlayers.filter(
			(row) => row.team === team.id && row.role === role,
		);
		if (candidates.length < 2) return [];
		// lolesports has no starter flag: its page lists the whole roster of a
		// position in no meaningful order. Only a lone listed candidate counts.
		const listed = new Set(
			official(snapshotTeam(snapshot, team), role).map(handleKey),
		);
		const named = candidates.filter((row) => listed.has(handleKey(row.name)));
		if (named.length !== 1) return [];
		return candidates.map(({ id }) => [id, id !== named[0]?.id] as const);
	};
	return snapshots.map((snapshot) => {
		const inLeague = leagueTeamIds(snapshot, exceptions);
		const subs = new Map(
			snapshot.teams
				.filter(({ id }) => inLeague.has(id))
				.flatMap((team) =>
					Object.values(apiRoles).flatMap((role) =>
						flagged(snapshot, team, role),
					),
				),
		);
		return {
			...snapshot,
			seasonPlayers: snapshot.seasonPlayers.map((row) => ({
				...row,
				sub: subs.get(row.id) ?? row.sub,
			})),
		};
	});
}
