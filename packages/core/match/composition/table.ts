import type { AiContent, MatchContent, Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import { indexContent } from "../../content/content-index";
import type { MatchCause } from "../cause-keys";
import { type Contest, PHASES, type Phase } from "../profile";
import type { Lineup } from "../profile/factors";
import { capComposition } from "./cap";
import {
	type CrossingRow,
	compCoherence,
	compIdentity,
	crossingSide,
} from "./crossings";
import { compDamageProfile, type DamageChampion } from "./damage-profile";
import type { IdentityChampion } from "./identities";
import { compLockdown, type LockdownChampion } from "./lockdown";

type Champion = DamageChampion & LockdownChampion & IdentityChampion;
type Team = Readonly<Record<Role, Champion>>;
/** The content and both lineups of a game. */
interface Game {
	readonly draft: AiContent;
	readonly match: MatchContent;
	readonly blue: Lineup;
	readonly red: Lineup;
}

/** The contests the composition plays in (plan 08). */
const COMPOSED = ["fight", "objective", "siege"] as const;
type Composed = (typeof COMPOSED)[number] & Contest;

/** Blue's edge from the composition, capped, in each contest and phase. */
export type CompositionTable = Readonly<
	Record<Composed, Readonly<Record<Phase, readonly MatchCause[]>>>
>;

function team(draft: AiContent, match: MatchContent, lineup: Lineup): Team {
	const { champions } = indexContent(draft);
	const of = (role: Role): Champion => {
		const id = lineup.roles[role];
		const champion = champions.get(id);
		const stats = match.champions.find((c) => c.id === id);
		if (!champion || !stats)
			throw new Error(`No match data for champion ${id}`);
		const { damage, archetypes, kit, ccKinds, split, power, positions } =
			champion;
		const { cc, mobility, frontline } = stats;
		return {
			id,
			damage,
			archetypes,
			kit,
			ccKinds,
			split,
			power,
			positions: positions.map((p) => p.role),
			cc,
			mobility,
			frontline,
		};
	};
	return Object.fromEntries(ROLES.map((role) => [role, of(role)])) as Team;
}

/**
 * What the composition of each team is worth against the other's (plan 08,
 * #350, #351), once per game: the identity crossing by contest and phase, the
 * coherence, the damage profile against the rival frontline and the lockdown
 * on its immobile carries, under the global cap of 8 points. `without` puts
 * one crossing row at zero, for K9.
 */
export function compositionTable(
	{ draft, match, blue, red }: Game,
	without?: CrossingRow,
): CompositionTable {
	const ours = team(draft, match, blue);
	const theirs = team(draft, match, red);
	const sides = { blue: crossingSide(ours), red: crossingSide(theirs) };
	const coherence = compCoherence(sides.blue, sides.red).points;
	const damage = compDamageProfile(ours, theirs).points;
	const lockdown = compLockdown(ours, theirs).points;
	const causes = (contest: Composed, phase: Phase) =>
		capComposition<MatchCause>([
			{
				key: "identity",
				points: compIdentity(sides.blue, sides.red, contest, phase, without)
					.points,
			},
			{ key: "coherence", points: coherence },
			{ key: "damage", points: damage },
			{ key: "lockdown", points: contest === "fight" ? lockdown : 0 },
		]).filter((c) => c.points !== 0);
	return Object.fromEntries(
		COMPOSED.map((contest) => [
			contest,
			Object.fromEntries(
				PHASES.map((phase) => [phase, causes(contest, phase)]),
			),
		]),
	) as unknown as CompositionTable;
}
