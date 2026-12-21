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
import { gamePlan, type Plans } from "./plans";

type Champion = DamageChampion & LockdownChampion & IdentityChampion;
type Team = Readonly<Record<Role, Champion>>;
/** The content and both lineups of a game. */
interface Game {
	readonly draft: AiContent;
	readonly match: MatchContent;
	readonly blue: Lineup;
	readonly red: Lineup;
}

/**
 * What the identity crossing weighs in `edge`, after the caps, which stay in
 * base points (plan 41, decision of 09-12-2026). With 1 a crossing moved a
 * game by 0–0.5 pp; with 8 a fight or siege row moves it by 1.7–3 pp, under
 * the pro ceilings.
 */
const CROSSING_SCALE = 8;

/** The contests the composition plays in (plan 08). */
const COMPOSED = ["fight", "objective", "siege"] as const;
type Composed = (typeof COMPOSED)[number] & Contest;

/** Blue's edge from the composition, capped, in each contest and phase. */
export type CompositionTable = Readonly<
	Record<Composed, Readonly<Record<Phase, readonly MatchCause[]>>>
>;

function team(
	draft: AiContent,
	match: MatchContent,
	lineup: Pick<Lineup, "roles">,
): Team {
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

/** The identities of the composition of `lineup`, as the crossings read them. */
export const compositionOf = (
	draft: AiContent,
	match: MatchContent,
	lineup: Pick<Lineup, "roles">,
) => crossingSide(team(draft, match, lineup));

/** The game plan of each team, from its identities (plan 08, #355). */
export function gamePlans({ draft, match, blue, red }: Game): Plans {
	return {
		blue: gamePlan(compositionOf(draft, match, blue)),
		red: gamePlan(compositionOf(draft, match, red)),
	};
}

/**
 * What the composition of each team is worth against the other's (plan 08,
 * #350, #351), once per game: the identity crossing by contest and phase, the
 * coherence, the damage profile against the rival frontline and the lockdown
 * on its immobile carries, under the global cap of 8 points; then the
 * crossing is multiplied by `CROSSING_SCALE` (plan 41). `without` puts one
 * crossing row or several at zero, for K9 and K59.
 */
export function compositionTable(
	{ draft, match, blue, red }: Game,
	without?: CrossingRow | readonly CrossingRow[],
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
		])
			.map((c) =>
				c.key === "identity" ? { ...c, points: c.points * CROSSING_SCALE } : c,
			)
			.filter((c) => c.points !== 0);
	return Object.fromEntries(
		COMPOSED.map((contest) => [
			contest,
			Object.fromEntries(
				PHASES.map((phase) => [phase, causes(contest, phase)]),
			),
		]),
	) as unknown as CompositionTable;
}
