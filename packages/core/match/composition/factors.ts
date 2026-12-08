import type { AiContent, MatchContent, Role } from "@rift-legends/contracts";
import { indexContent } from "../../content/content-index";
import type { Fixed } from "../../math";
import type { Lineup } from "../profile/factors";
import { compDamageProfile, type DamageChampion } from "./damage-profile";
import { compLockdown, type LockdownChampion } from "./lockdown";

type Team = Readonly<Record<Role, DamageChampion & LockdownChampion>>;

function team(draft: AiContent, match: MatchContent, lineup: Lineup): Team {
	const { champions } = indexContent(draft);
	const of = (role: Role) => {
		const id = lineup.roles[role];
		const champion = champions.get(id);
		const stats = match.champions.find((c) => c.id === id);
		if (!champion || !stats)
			throw new Error(`No match data for champion ${id}`);
		const { damage, archetypes, kit, ccKinds, split } = champion;
		const { cc, mobility, frontline } = stats;
		return { damage, archetypes, kit, ccKinds, split, cc, mobility, frontline };
	};
	return {
		top: of("top"),
		jungle: of("jungle"),
		mid: of("mid"),
		bot: of("bot"),
		support: of("support"),
	};
}

/**
 * What the composition is worth to `us` against `them` (plan 08, #350): the
 * damage profile takes its penalty off, the lockdown on the rival's immobile
 * carries adds up to 3 points. Each side keeps its own, so the edge between
 * both is the margin of `compDamageProfile` and `compLockdown`.
 */
export function compositionFactors(
	draft: AiContent,
	match: MatchContent,
	us: Lineup,
	them: Lineup,
): { damage: Fixed; lockdown: Fixed } {
	const ours = team(draft, match, us);
	const theirs = team(draft, match, them);
	return {
		damage: -compDamageProfile(ours, theirs).blue.penalty as Fixed,
		lockdown: compLockdown(ours, theirs).blue.points as Fixed,
	};
}
