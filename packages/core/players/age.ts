import type { Role } from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import { AGE_ROLE_SHIFT } from "@rift-legends/contracts/player-development";
import { ROLES } from "@rift-legends/contracts/roles";
import { roundHalfEven } from "../math/int.ts";
import { weighted } from "../rng/helpers.ts";
import { SCOPES } from "../rng/scopes.ts";
import { deriveSeed, idWords } from "../rng/seeds.ts";
import { createRng } from "../rng/streams.ts";

/** Weights of the shifts −2, −1, 0, +1 and +2 years (plan 16, §4). */
const PEAK_WEIGHTS = [1, 2, 4, 2, 1] as const;

/** Age of a role whose players all lack a birth date (fictional content). */
const FALLBACK_AGE = 23;

interface AgedPlayer {
	readonly role: Role;
	readonly birthDate?: string | undefined;
}

/**
 * The player's own peak shift, from −2 (early) to +2 (late) years. It comes
 * from the career seed, so it changes between careers (D3), and it is hidden
 * (D4): no state stores it.
 */
export function agePeak(careerSeed: number, player: string): number {
	const rng = createRng(
		deriveSeed(careerSeed, SCOPES.agePeak, ...idWords(player)),
	);
	return weighted(rng, PEAK_WEIGHTS) - 2;
}

function median(sorted: readonly number[]): number {
	const upper = sorted[sorted.length >> 1] ?? FALLBACK_AGE;
	if (sorted.length % 2 === 1) return upper;
	const lower = sorted[(sorted.length >> 1) - 1] ?? upper;
	return roundHalfEven(lower + upper, 2);
}

/** Median age on `today` of each role's players with a known birth date (E8). */
export function roleMedianAges(
	players: readonly AgedPlayer[],
	today: string,
): Record<Role, number> {
	const ages = new Map<Role, number[]>(ROLES.map((role) => [role, []]));
	for (const player of players) {
		const age = ageOn(player.birthDate, today);
		if (age !== undefined) ages.get(player.role)?.push(age);
	}
	return Object.fromEntries(
		ROLES.map((role) => [
			role,
			median((ages.get(role) ?? []).sort((a, b) => a - b)),
		]),
	) as Record<Role, number>;
}

/** Age for the curve; without a birth date, the role median, marked estimated. */
export function developmentAge(
	player: AgedPlayer,
	today: string,
	medians: Readonly<Record<Role, number>>,
): { age: number; estimated: boolean } {
	const age = ageOn(player.birthDate, today);
	return age === undefined
		? { age: medians[player.role], estimated: true }
		: { age, estimated: false };
}

/** The age that counts for the curve and for retiring: without his own peak and role shifts. */
export const effectiveAge = (player: {
	readonly role: Role;
	readonly age: number;
	readonly peak: number;
}): number => player.age - player.peak - AGE_ROLE_SHIFT[player.role];
