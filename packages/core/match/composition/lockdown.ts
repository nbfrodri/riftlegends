import type { AiContent, Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import { type Fixed, mul, SCALE } from "../../math";
import { clamp } from "../../math/int";

type Champion = AiContent["champions"][number];

/** What the lockdown reads of a champion (#340). */
export interface LockdownChampion {
	readonly archetypes: Champion["archetypes"];
	readonly kit?: Champion["kit"];
	/** Hard CC kinds of the kit; without them the kit is unknown and adds nothing. */
	readonly ccKinds?: Champion["ccKinds"];
	/** 0 to 10, from the match content. */
	readonly cc: number;
	readonly mobility: number;
}

/** A team's champion in each role; a missing role is an empty slot. */
export type LockdownTeam = Readonly<Partial<Record<Role, LockdownChampion>>>;

/** One side's reliable CC on the rival's immobile carries. */
export interface LockdownSide {
	/** Own champions with reliable CC. */
	readonly controllers: number;
	/** Rival carries with little mobility. */
	readonly exposed: number;
	/** Rival champions that protect them. */
	readonly protectors: number;
	/** The product of both signals and the share left unprotected, per 10,000. */
	readonly value: number;
	/** What the value is worth to the side, up to 3 points. */
	readonly points: number;
}

/** Reliable CC needs this much `cc` (plan 08). */
const RELIABLE_CC = 7;
/** A carry this mobile or less cannot escape it. */
const IMMOBILE = 3;
/** Each controller or exposed carry is half of its signal. */
const PER_MEMBER = 5000;
/** Each protector covers a quarter, up to three quarters. */
const PER_PROTECTOR = 2500;
const MAX_COVER = 7500;
/** 3 points: the cap of the factor (plan 08). */
const POINTS = 3;

const members = (
	team: LockdownTeam,
	test: (champion: LockdownChampion) => boolean,
) => ROLES.filter((role) => team[role] && test(team[role])).length;

const controls = (c: LockdownChampion) =>
	c.cc >= RELIABLE_CC &&
	(c.ccKinds?.includes("targeted") === true ||
		c.ccKinds?.includes("knockup") === true);
const isExposed = (c: LockdownChampion) =>
	c.mobility <= IMMOBILE &&
	(c.archetypes.includes("carry") || c.archetypes.includes("hypercarry"));
const protects = (c: LockdownChampion) =>
	c.archetypes.includes("peel") ||
	c.kit?.includes("disengage") === true ||
	c.kit?.includes("enchanter") === true;

const signal = (count: number) =>
	(count * PER_MEMBER > SCALE ? SCALE : count * PER_MEMBER) as Fixed;

function side(own: LockdownTeam, rival: LockdownTeam): LockdownSide {
	const controllers = members(own, controls);
	const exposed = members(rival, isExposed);
	const protectors = members(rival, protects);
	const cover = protectors * PER_PROTECTOR;
	const open = (SCALE - (cover > MAX_COVER ? MAX_COVER : cover)) as Fixed;
	const value = mul(mul(signal(controllers), signal(exposed)), open);
	return { controllers, exposed, protectors, value, points: value * POINTS };
}

/**
 * The lockdown of both teams (`compLockdown`, plan 08, C7 and C8): reliable CC
 * (`targeted` or `knockup` with `cc` 7 or more) on carries with `mobility` 3
 * or less, less what the rival's protectors cover. `points` is blue's edge in
 * fights: blue's value minus red's, at most one unit each way, times 3.
 */
export function compLockdown(blue: LockdownTeam, red: LockdownTeam) {
	const ours = side(blue, red);
	const theirs = side(red, blue);
	return {
		points: clamp(ours.value - theirs.value, -SCALE, SCALE) * POINTS,
		blue: ours,
		red: theirs,
	};
}
