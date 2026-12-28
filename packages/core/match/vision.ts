import type { Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { clamp, idiv, roundHalfEven } from "../math/int";

/**
 * Vision score per 30 minutes, in tenths, of a player with the reference
 * attribute, by role. The pro mean (Leaguepedia, 4,756 lines of six leagues):
 * the support wards for the team and the jungle clears; the rest barely place
 * any.
 */
const VISION_PER_30: Record<Role, number> = {
	top: 403,
	jungle: 542,
	mid: 403,
	bot: 404,
	support: 1266,
};
/**
 * The attribute that scores the reference, the mean of the real teams' players
 * (70.5 to 71.9 by role), and the change per point (bp).
 */
const VISION_REFERENCE = 71;
const VISION_PER_POINT = 50;
/** Won contests of jungle and pits move the score between ±10 %. */
const VISION_CONTEST = 2000;

/**
 * Vision score of a player: the role's rate over the game length, scaled by
 * the `vision` attribute and by the share of the jungle and pit contests the
 * team won (5,000 without any). Integer and deterministic.
 */
export function visionScore(
	role: Role,
	vision: number,
	contested: number | null,
	seconds: number,
): number {
	const attribute = clamp(
		SCALE + VISION_PER_POINT * (vision - VISION_REFERENCE),
		0,
		3 * SCALE,
	);
	const contest =
		SCALE -
		VISION_CONTEST / 2 +
		idiv(VISION_CONTEST * (contested ?? SCALE / 2), SCALE);
	return idiv(
		idiv(VISION_PER_30[role] * seconds * attribute, 18_000) * contest,
		SCALE * SCALE,
	);
}

export interface Wards {
	readonly wardsPlaced: number;
	readonly wardsCleared: number;
	readonly controlWards: number;
}

/**
 * Wards per point of vision score of each role, per 10,000 (plan 42, P1): the
 * pros' in the 1,703 timelines of 2026 (`roles` of `timelines.json`).
 */
const WARDS_PER_VISION: Readonly<Record<Role, Wards>> = {
	top: { wardsPlaced: 3288, wardsCleared: 1364, controlWards: 1054 },
	jungle: { wardsPlaced: 2027, wardsCleared: 2159, controlWards: 1435 },
	mid: { wardsPlaced: 3233, wardsCleared: 1808, controlWards: 1261 },
	bot: { wardsPlaced: 3362, wardsCleared: 2486, controlWards: 1006 },
	support: { wardsPlaced: 4744, wardsCleared: 1142, controlWards: 1173 },
};

/** The wards a `vision` score stands for in a role: an estimate (#1374). */
export function wardsOf(role: Role, vision: number): Wards {
	const of = (kind: keyof Wards) =>
		roundHalfEven(vision * WARDS_PER_VISION[role][kind], SCALE);
	return {
		wardsPlaced: of("wardsPlaced"),
		wardsCleared: of("wardsCleared"),
		controlWards: of("controlWards"),
	};
}
