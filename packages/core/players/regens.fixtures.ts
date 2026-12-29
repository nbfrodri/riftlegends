import {
	type AiContent,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
	type SoloqParams,
} from "@rift-legends/contracts";
import { nickKey } from "../identity/nick";
import { idiv } from "../math/int";
import type { RegenRegion, RegionPlayer } from "./regens";

export const evenly = (count: number) =>
	Object.fromEntries(ROLES.map((role) => [role, count])) as Record<
		Role,
		number
	>;

const attributesAt = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

/** `teams` clubs of five starters whose median level is `level`. */
export function squads(
	teams: number,
	level: number,
	nationality: string,
): RegionPlayer[] {
	return Array.from({ length: teams }, (_, club) =>
		ROLES.map((role) => ({
			role,
			// Around the median: −1, 0, +1, 0, −1...
			level: level + ((club % 3) - 1) * Number(club < teams - (teams % 3)),
			attributes: attributesAt(level - 6),
			nationality,
			personality: club % 2 ? ("loyal" as const) : ("ambitious" as const),
		})),
	).flat();
}

type Champion = AiContent["champions"][number];

const champion = (role: Role, n: number): Champion => ({
	id: `${role}-${n}`,
	name: `${role} ${n}`,
	positions: [{ role, tier: "B" }],
	damage: "mixed",
	archetypes: [],
	power: "mid",
});

/** `count` champions of each position. */
export const championsOf = (count: number) =>
	ROLES.flatMap((role) =>
		Array.from({ length: count }, (_, n) => champion(role, n)),
	);

export function regenRegion(
	region: SoloqParams["region"] = "KR",
	changes: Partial<RegenRegion> = {},
): RegenRegion {
	return {
		region,
		players: squads(
			9,
			76,
			{ KR: "KR", CN: "CN", EUW: "FR", NA: "US", BR: "BR", LCP: "VN" }[region],
		),
		active: evenly(9),
		champions: championsOf(12),
		style: { champions: [] },
		...changes,
	};
}

export const takenBy = (...nicks: string[]) => new Set(nicks.map(nickKey));

/** The value at `share` percent of `values`. */
export function percentile(values: readonly number[], share: number) {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[idiv((sorted.length - 1) * share, 100)] ?? Number.NaN;
}
