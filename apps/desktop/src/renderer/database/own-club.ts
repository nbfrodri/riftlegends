import type { Role, SeriesOptions, StaffRole } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { DatabasePlayer } from "./database-filters";
import { type Member, type Staff, staffSlots } from "./staff-table";

// The user's own people in the role of somebody, who come first to compare
// them with (#2252). Never the person themselves.

/** The user's club and who starts for it, each in the position they play. */
export interface OwnClub {
	readonly id: string;
	readonly lineup: readonly Pick<
		SeriesOptions["teams"][number]["players"][number],
		"id" | "role"
	>[];
}

export interface OwnPlayer {
	readonly player: DatabasePlayer;
	readonly starts: boolean;
}

/**
 * Who starts for the club in the player's position, even if it is not his
 * own, and then who waits for it on the bench, best first.
 */
export function ownPlayers(
	{ id, role }: Pick<DatabasePlayer, "id" | "role">,
	players: readonly DatabasePlayer[],
	club: OwnClub | undefined,
): OwnPlayer[] {
	if (!club) return [];
	const starting = new Map(club.lineup.map((one) => [one.id, one.role]));
	return players
		.filter(
			(one) =>
				one.team === club.id &&
				one.id !== id &&
				(starting.get(one.id) ?? one.role) === role,
		)
		.map((player) => ({ player, starts: starting.has(player.id) }))
		.sort(
			(a, b) =>
				Number(b.starts) - Number(a.starts) ||
				b.player.level - a.player.level ||
				(a.player.id < b.player.id ? -1 : 1),
		);
}

interface Post {
	readonly role: StaffRole;
	/** Only a position coach's; without it, any of them. */
	readonly position?: Role | undefined;
}

export interface OwnMember {
	readonly member: Member;
	/** The post they hold, by its name. */
	readonly post: string;
}

/**
 * Who holds in the club the posts of the member: the one they are looked at
 * for, those they hold in their club or the one they are known for.
 */
export function ownStaff(
	member: Member,
	members: readonly Member[],
	positions: Staff["positions"],
	{
		club,
		wanted,
		t,
	}: {
		club: string | undefined;
		wanted: StaffRole | undefined;
		t: Translate;
	},
): OwnMember[] {
	if (club === undefined) return [];
	const posts = postsOf(member, positions, wanted, t);
	const own = new Map<string, OwnMember>();
	for (const slot of staffSlots(positions[club], t)) {
		const holder = members.find(({ id }) => id === slot.id);
		const isSame = posts.some(
			({ role, position }) =>
				role === slot.role &&
				(position === undefined || position === slot.position),
		);
		if (isSame && holder && holder.id !== member.id && !own.has(holder.id))
			own.set(holder.id, { member: holder, post: slot.label });
	}
	return [...own.values()];
}

function postsOf(
	{ id, team, knownRole }: Member,
	positions: Staff["positions"],
	wanted: StaffRole | undefined,
	t: Translate,
): readonly Post[] {
	if (wanted && wanted !== knownRole.role) return [{ role: wanted }];
	const held =
		wanted || team === null
			? []
			: staffSlots(positions[team], t).filter((slot) => slot.id === id);
	return held.length ? held : [knownRole];
}
