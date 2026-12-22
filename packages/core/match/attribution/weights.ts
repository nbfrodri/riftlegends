import {
	type AiContent,
	type ARCHETYPES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { clamp } from "../../math/int";
import { type ChampionKind, championKind, killFactor } from "../champion-kind";

type Archetype = (typeof ARCHETYPES)[number];

/**
 * Base weights per role, in order top, jungle, mid, bot, support (plan 08,
 * R1), in tenths. Since #326 they carry the pros' mean of the archetype
 * factor they had before (top 36 × 1.048, jungle 34 × 1.195, mid 50 × 1.045,
 * bot 64 × 1.192, support 10 × 0.830): the kind factor that replaced it
 * averages 1 over the pros.
 */
export const KILL_BASE: Readonly<Record<Role, number>> = {
	top: 377,
	jungle: 406,
	mid: 523,
	bot: 763,
	support: 83,
};
export const ASSIST_BASE: Readonly<Record<Role, number>> = {
	top: 8,
	jungle: 25,
	mid: 55,
	bot: 60,
	support: 400,
};

/**
 * Who takes a team's next kill, per 1,000: more often the more kills he has,
 * from 0 to 7 or more, and each role by what is left of its share without them
 * (#540). They are not the pros' own table (`timelines.json`, `kills.weights`)
 * but what gives it back in the played games: a player's attributes and
 * champion already make him take more of the kills (#1927). Refit them with
 * the "Who takes the next kill" table of `pnpm calibrate:match`.
 */
export const KILLS_SO_FAR = [
	1000, 1186, 1298, 1408, 1467, 1562, 1739, 2003,
] as const;
export const ROLE_FORM: Readonly<Record<Role, number>> = {
	top: 977,
	jungle: 1072,
	mid: 1010,
	bot: 926,
	support: 1225,
};

const ASSIST_FAVOURS: readonly Archetype[] = ["engage", "peel", "utility"];
const ASSIST_OPPOSES: readonly Archetype[] = ["carry", "hypercarry"];

/** One factor moves a weight at most this much, in thousandths (0.75–1.25). */
const SWING = 250;
/** Thousandths per point of the two attributes' sum away from 100. */
const PER_POINT = 3;

type Attributes = Pick<
	Record<PlayerAttribute, number>,
	"mechanics" | "positioning" | "communication" | "teamfight"
>;

/** 1,000 ± `SWING`: up if the champion fits, down if it is the opposite. */
function archetypeFactor(
	archetypes: readonly Archetype[],
	favours: readonly Archetype[],
	opposes: readonly Archetype[],
) {
	const fits = archetypes.filter((a) => favours.includes(a)).length > 0 ? 1 : 0;
	const clashes =
		archetypes.filter((a) => opposes.includes(a)).length > 0 ? 1 : 0;
	return 1000 + SWING * (fits - clashes);
}

/** 1,000 ± `SWING`, centred on an average of 50 in the two attributes. */
const attributeFactor = (a: number, b: number) =>
	clamp(1000 + (a + b - 100) * PER_POINT, 1000 - SWING, 1000 + SWING);

/**
 * Integer weights of a role to score or to help a kill: the role's base times
 * a champion and an attribute factor (each in thousandths). To score, the
 * champion counts by its kind, as often as the pros of that kind score
 * (#326); to assist, by its archetypes.
 */
export function roleWeights(
	role: Role,
	archetypes: readonly Archetype[],
	attributes: Attributes,
	kind: ChampionKind | null = null,
) {
	return {
		kill:
			KILL_BASE[role] *
			killFactor(role, kind) *
			attributeFactor(attributes.mechanics, attributes.positioning),
		assist:
			ASSIST_BASE[role] *
			archetypeFactor(archetypes, ASSIST_FAVOURS, ASSIST_OPPOSES) *
			attributeFactor(attributes.communication, attributes.teamfight),
	};
}

/**
 * The kind of each role's champion and the weights of each role to score and
 * to assist a kill, for one side (#326, #346).
 */
export function sideWeights(
	champions: ReadonlyMap<string, AiContent["champions"][number]>,
	roles: Readonly<Record<Role, string>>,
	roster: readonly Attributes[],
) {
	const per = <T>(of: (role: Role, i: number) => T) =>
		Object.fromEntries(ROLES.map((role, i) => [role, of(role, i)])) as Record<
			Role,
			T
		>;
	const kinds = per((role) => championKind(champions.get(roles[role])));
	const attribution = per((role, i) =>
		roleWeights(
			role,
			champions.get(roles[role])?.archetypes ?? [],
			roster[i] as Attributes,
			kinds[role],
		),
	);
	return { kinds, attribution };
}
