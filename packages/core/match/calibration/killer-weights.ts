import type { Role } from "@rift-legends/contracts";

// Who takes a team's next kill (#540, #1927). The data pipeline measures the
// pros with it under plain node (`pipeline.ts`), so it has no other core
// import: the target of the fit and the simulation come from the same code.

/**
 * Who took each kill of a game, in the order they fell, by seat: 1 to 5 the
 * blue side and 6 to 10 the red one, in the order of the roles; 0, nobody.
 */
export type KillTakers = readonly number[];

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
/** Kills so far that share a weight from this count on. */
const mostKills = 7;

/** A kill as its team saw it: the kills so far of the five, by role, and whose it was. */
interface Taken {
	readonly soFar: readonly number[];
	readonly by: number;
}

/** The kills of a game, each with what its team had before it. */
function takenIn(takers: KillTakers): Taken[] {
	const soFar = [Array<number>(5).fill(0), Array<number>(5).fill(0)];
	return takers.flatMap((killer) => {
		const team = soFar[killer > 5 ? 1 : 0];
		const by = (killer - 1) % 5;
		if (killer === 0 || !team) return [];
		const taken = { soFar: [...team], by };
		const kills = team[by] ?? 0;
		team[by] = kills < mostKills ? kills + 1 : mostKills;
		return [taken];
	});
}

/** Kills taken over the ones the weights expect, by role or by the kills so far. */
function takenOverExpected(
	kills: readonly Taken[],
	byRole: readonly number[],
	byKills: readonly number[],
	key: "role" | "kills",
) {
	const size = key === "role" ? byRole.length : byKills.length;
	const taken = Array<number>(size).fill(0);
	const expected = Array<number>(size).fill(0);
	const add = (sums: number[], at: number, more: number) => {
		sums[at] = (sums[at] ?? 0) + more;
	};
	for (const { soFar, by } of kills) {
		const weights = soFar.map(
			(count, role) => (byRole[role] ?? 0) * (byKills[count] ?? 1),
		);
		const total = weights.reduce((sum, weight) => sum + weight, 0);
		for (const [role, count] of soFar.entries()) {
			const at = key === "role" ? role : count;
			add(expected, at, (weights[role] ?? 0) / total);
			if (role === by) add(taken, at, 1);
		}
	}
	return expected.map((sum, at) => (sum > 0 ? (taken[at] ?? 0) / sum : 1));
}

/**
 * How much more often, per 1,000, a player with 0 to 7 or more kills takes his
 * team's next one than one with none, and each role's share of all the kills
 * (0 to 1). The kills are measured against what each role takes by itself:
 * each round corrects both by the kills taken over the ones they expect, and
 * 20 settle them.
 */
export function killerWeights(games: readonly KillTakers[]) {
	const kills = games.flatMap(takenIn);
	const shares = roles.map(
		(_, role) =>
			kills.filter(({ by }) => by === role).length / (kills.length || 1),
	);
	let byRole: readonly number[] = shares;
	let byKills: readonly number[] = Array<number>(mostKills + 1).fill(1);
	for (let round = 0; round < 20; round++) {
		const ofKills = takenOverExpected(kills, byRole, byKills, "kills");
		byKills = byKills.map((factor, at) => factor * (ofKills[at] ?? 1));
		const ofRole = takenOverExpected(kills, byRole, byKills, "role");
		byRole = byRole.map((factor, role) => factor * (ofRole[role] ?? 1));
	}
	const [none = 1] = byKills;
	return {
		kills: byKills.map((factor) => (1000 * factor) / none),
		shares: Object.fromEntries(
			roles.map((role, i) => [role, shares[i] ?? 0]),
		) as Record<Role, number>,
	};
}
