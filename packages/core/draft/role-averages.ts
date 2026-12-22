import {
	type ContentDatabase,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLE_AVERAGE_REFERENCES,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

// What a player is compared with on the player card (#865): the average
// attributes of the players of the role in their league, their region, the
// world and the starters of the top leagues.
//
// The Database averages the content's attributes. In the career (plan 14)
// the same `roleAverages` will get every player with the career's current
// attributes, so the averages follow the players as they change.

type Attributes = Readonly<Record<PlayerAttribute, number>>;
type Average = ContentDatabase["averages"][number];

/** Each attribute's mean over a group, a whole number rounded half to even. */
export function averageAttributes(
	group: readonly Attributes[],
): Record<PlayerAttribute, number> {
	return attributeMeans(PLAYER_ATTRIBUTES, group);
}
export function attributeMeans<K extends string>(
	keys: readonly K[],
	group: readonly Readonly<Record<K, number>>[],
): Record<K, number> {
	return Object.fromEntries(
		keys.map((key) => [
			key,
			roundHalfEven(
				group.reduce((sum, player) => sum + player[key], 0),
				group.length,
			),
		]),
	) as Record<K, number>;
}

interface RatedPlayer {
	team: string | null;
	role: Role;
	sub: boolean;
	attributes: Attributes;
}

interface Affiliation {
	id: string;
	league?: string | undefined;
	/** Named after the region's top league. */
	region?: string | undefined;
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The averages of every role with players: one per league and region (by id),
 * then the world and the top-league starters. A top league is the one a region
 * is named after; its second divisions share the region but not the name.
 */
export function roleAverages(
	players: readonly RatedPlayer[],
	teams: readonly Affiliation[],
): Average[] {
	const teamOf = new Map(teams.map((team) => [team.id, team]));
	const groupsOf = (player: RatedPlayer) => {
		const team = player.team === null ? undefined : teamOf.get(player.team);
		return {
			league: team?.league,
			region: team?.region,
			world: "",
			starters:
				!player.sub && team?.league !== undefined && team.league === team.region
					? ""
					: undefined,
		};
	};
	return ROLES.flatMap((role) => {
		const inRole = players.filter((player) => player.role === role);
		return ROLE_AVERAGE_REFERENCES.flatMap((reference) => {
			const groups = new Map<string, Attributes[]>();
			for (const player of inRole) {
				const group = groupsOf(player)[reference];
				if (group === undefined) continue;
				const members = groups.get(group);
				if (members) members.push(player.attributes);
				else groups.set(group, [player.attributes]);
			}
			return [...groups.keys()].sort(byId).map((group) => ({
				role,
				reference,
				...(group && { group }),
				attributes: averageAttributes(groups.get(group) ?? []),
			}));
		});
	});
}
