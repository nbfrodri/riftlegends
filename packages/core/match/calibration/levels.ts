import { type MapSnapshot, ROLES, type Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";

/** Minutes K41 compares the level of each role at (#338). */
export const LEVEL_MINUTES = [5, 10, 15, 20, 25, 30] as const;

/** The highest level the game models; the pro top reaches 20 by his role quest. */
const MAX_LEVEL = 18;

/** The ten players' levels at each minute of K41 the game reached. */
export function levelsAt(
	snapshots: readonly MapSnapshot[],
): Record<number, readonly number[]> {
	const levels: Record<number, readonly number[]> = {};
	for (const minute of LEVEL_MINUTES) {
		const snapshot = snapshots.find((s) => s.minute === minute);
		// The last snapshot is the nexus' second, not a whole minute.
		if (!snapshot || snapshot === snapshots.at(-1)) continue;
		levels[minute] = snapshot.players.map((p) => p.level ?? 1);
	}
	return levels;
}

/** Median pro level of a role at a minute (#527), capped at 18. */
export const proLevel = (role: Role, minute: number) => {
	const tenths = timelines.levelCurve[role][minute] ?? 0;
	const level = (tenths - (tenths % 10)) / 10;
	return level > MAX_LEVEL ? MAX_LEVEL : level;
};

const median = (values: readonly number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[(sorted.length - (sorted.length % 2)) / 2] ?? 0;
};

/** K41: the median level of each role at each minute, sim and pro. */
export function levelRows(
	games: readonly { readonly levels: Record<number, readonly number[]> }[],
) {
	return ROLES.flatMap((role, index) =>
		LEVEL_MINUTES.map((minute) => {
			const values = games.flatMap((g) => {
				const at = g.levels[minute];
				return at ? [at[index] ?? 1, at[index + ROLES.length] ?? 1] : [];
			});
			return {
				role,
				minute,
				sim: median(values),
				pro: proLevel(role, minute),
				players: values.length,
			};
		}),
	);
}
