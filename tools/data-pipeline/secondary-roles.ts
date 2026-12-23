import { ROLES } from "../../packages/contracts/roles.ts";
import type { Role } from "./attributes.ts";
import { type Season, seasonWeight } from "./career.ts";

export type GamesByRole = Partial<Record<Role, number>>;

/** Fewer games than these in a position do not make it a secondary one. */
const minGames = 5;
/** Mastery approaches `base + span`; `halfGames` weighted games earn half the span. */
const mastery = { base: 40, span: 55, halfGames: 20 } as const;

/**
 * The positions a player has played besides the `main` one of the content,
 * with their mastery (plan 50, D2). Games of past seasons weigh as in
 * `careerStrength`; those of the season in play weigh 1.
 */
export function secondaryRoles({
	main,
	seasons,
	thisSeason,
	current,
}: {
	main: Role;
	seasons: readonly Season[];
	thisSeason: GamesByRole;
	current: number;
}) {
	const played = [
		{ weight: 1, gamesByRole: thisSeason },
		...seasons.map(({ year, gamesByRole = {} }) => ({
			weight: seasonWeight(year, current),
			gamesByRole,
		})),
	].filter(({ weight }) => weight > 0);
	return ROLES.flatMap((role) => {
		if (role === main) return [];
		let games = 0;
		let weighted = 0;
		for (const { weight, gamesByRole } of played) {
			const count = gamesByRole[role] ?? 0;
			games += count;
			weighted += weight * count;
		}
		if (games < minGames) return [];
		const share = weighted / (weighted + mastery.halfGames);
		return [{ role, mastery: mastery.base + Math.round(mastery.span * share) }];
	});
}
