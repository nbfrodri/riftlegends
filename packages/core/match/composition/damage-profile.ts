import type { AiContent, Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import { type Fixed, mul, SCALE } from "../../math";
import { roundHalfEven } from "../../math/int";
import { championKind, damageShareOf } from "../champion-kind";

type Champion = AiContent["champions"][number];

/** What the damage profile reads of a champion (#340, #326). */
export interface DamageChampion {
	readonly damage: Champion["damage"];
	readonly archetypes: Champion["archetypes"];
	readonly kit?: Champion["kit"];
	/** Physical, magic and true damage in %; without it, the damage type. */
	readonly split?: readonly [number, number, number] | undefined;
	/** 0 to 10, from the match content. */
	readonly frontline: number;
}

/** A team's champion in each role; a missing role is an empty slot. */
export type DamageTeam = Readonly<Partial<Record<Role, DamageChampion>>>;

/** One side's damage profile against the rival's frontline, per 10,000. */
export interface DamageSide {
	readonly physical: number;
	readonly magic: number;
	readonly true: number;
	/** How far the dominant of physical and magic is past 65 %. */
	readonly concentration: number;
	/** The rival's frontline, as strong as it gets at 10,000. */
	readonly rivalFrontline: number;
	/** Points the side loses for it, up to `MAX_PENALTY`. */
	readonly penalty: number;
}

/** Up to this share of one type, the mix is neutral (plan 08). */
const NEUTRAL_SHARE = 6500;
/** Each frontline point of the rival, per 10,000 of a full frontline. */
const FRONTLINE_POINT = 300;
/** A tank counts as this frontline at least. */
export const TANK_FRONTLINE = 6;
/** 3 points: the cap of the factor (decision of 23-11-2026). */
const MAX_PENALTY = 30_000 as Fixed;

/** The split of a champion without one, from its damage type; utility deals none. */
const FALLBACK: Record<Champion["damage"], readonly [number, number, number]> =
	{
		physical: [100, 0, 0],
		magic: [0, 100, 0],
		mixed: [50, 50, 0],
		utility: [0, 0, 0],
	};

function shares(team: DamageTeam) {
	const sums = [0, 0, 0];
	for (const role of ROLES) {
		const champion = team[role];
		if (!champion) continue;
		// The damage the role and kind are expected to deal (#326).
		const weight = damageShareOf(role, championKind(champion));
		const split = champion.split ?? FALLBACK[champion.damage];
		split.forEach((part, i) => {
			sums[i] = (sums[i] as number) + weight * part;
		});
	}
	const total = sums.reduce((a, b) => a + b, 0);
	const [physical, magic, trueShare] = sums.map((sum) =>
		total === 0 ? 0 : roundHalfEven(sum * SCALE, total),
	) as [number, number, number];
	return { physical, magic, true: trueShare };
}

function frontlineOf(team: DamageTeam) {
	let sum = 0;
	for (const role of ROLES) {
		const champion = team[role];
		if (!champion) continue;
		const tank = champion.archetypes.includes("tank");
		sum +=
			tank && champion.frontline < TANK_FRONTLINE
				? TANK_FRONTLINE
				: champion.frontline;
	}
	const strength = sum * FRONTLINE_POINT;
	return strength > SCALE ? SCALE : strength;
}

function side(own: DamageTeam, rival: DamageTeam): DamageSide {
	const split = shares(own);
	const dominant = split.physical > split.magic ? split.physical : split.magic;
	const concentration =
		dominant > NEUTRAL_SHARE
			? roundHalfEven((dominant - NEUTRAL_SHARE) * SCALE, SCALE - NEUTRAL_SHARE)
			: 0;
	const rivalFrontline = frontlineOf(rival);
	const penalty = mul(
		mul(concentration as Fixed, rivalFrontline as Fixed),
		MAX_PENALTY,
	);
	return { ...split, concentration, rivalFrontline, penalty };
}

/**
 * The damage profile of both teams (`compDamageProfile`, plan 08, C7 and C8):
 * damage concentrated past 65 % in physical or magic loses up to 3 points
 * against a strong rival frontline, which can buy resistances against it.
 * Mixed and true damage are neutral. `points` is blue's edge: the red penalty
 * minus the blue one.
 */
export function compDamageProfile(blue: DamageTeam, red: DamageTeam) {
	const ours = side(blue, red);
	const theirs = side(red, blue);
	return {
		points: theirs.penalty - ours.penalty,
		blue: ours,
		red: theirs,
	};
}
