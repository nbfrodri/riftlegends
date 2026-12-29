import type { Role } from "@rift-legends/contracts";
import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts/player-attributes";
import {
	AGE_GROUPS,
	ageChanges,
} from "@rift-legends/contracts/player-development";
import { SCALE } from "../math/fixed.ts";
import { clamp, idiv, min, roundHalfEven } from "../math/int.ts";
import { effectiveAge } from "./age.ts";
import { levelAfter } from "./level.ts";

type Attributes = Readonly<Record<PlayerAttribute, number>>;
type Remainders = Readonly<Partial<Record<PlayerAttribute, number>>>;

/** One player's year, on the preseason day (plan 16, §4). */
export interface DevelopmentInput {
	readonly role: Role;
	/** Whole years on the preseason day (`developmentAge`). */
	readonly age: number;
	/** Own peak shift, −2..+2 (`agePeak`). */
	readonly peak: number;
	readonly attributes: Attributes;
	/** Hundredths not yet shown, −99..99; a missing one is 0. */
	readonly remainders: Remainders;
	readonly level: number;
	/** Share of the decline that training holds back, 0..5000 of 10000 (plan 20). */
	readonly trained: number;
	/** A season without a club after competing (plan 16, L3). */
	readonly idle?: boolean;
}

/** Where an attribute's change comes from, in hundredths of a point. */
interface DevelopmentCauses {
	readonly age: number;
	readonly workEthic: number;
	/** Diminishing returns near 100; only on a rise. */
	readonly ceiling: number;
	/** Training, including SoloQ and the lack of team practice when idle. */
	readonly training: number;
}

export interface Development {
	readonly attributes: Attributes;
	/** Only the non-zero ones. */
	readonly remainders: Remainders;
	readonly level: number;
	/** Only the attributes whose hundredths changed. */
	readonly causes: Partial<Record<PlayerAttribute, DevelopmentCauses>>;
}

const MAX_TRAINED = SCALE / 2;
const MIN_FACTOR = SCALE / 2;
const MAX_FACTOR = (SCALE * 3) / 2;
const NEUTRAL_ETHIC = 70;
const ETHIC_SPAN = 120;
/** Points below 100 over which a rise slows down. */
export const CEILING_SPAN = 30;
/** Hundredths in a point, and the highest value of an attribute. */
export const POINT = 100;

const SOLO_QUEUE_TRAINING = SCALE / 4;
const TEAM_PLAY = new Set<PlayerAttribute>([
	"communication",
	"teamwork",
	"shotcalling",
	"objectiveControl",
]);

const groupOf = new Map<PlayerAttribute, keyof typeof AGE_GROUPS>(
	Object.entries(AGE_GROUPS).flatMap(([group, keys]) =>
		keys.map((key) => [key, group as keyof typeof AGE_GROUPS] as const),
	),
);

/** Fixed-point factors of a rise and a decline, each within 0.5..1.5 (E4). */
export function workEthicFactors(workEthic: number) {
	const shift = roundHalfEven((workEthic - NEUTRAL_ETHIC) * SCALE, ETHIC_SPAN);
	return {
		rise: clamp(SCALE + shift, MIN_FACTOR, MAX_FACTOR),
		fall: clamp(SCALE - shift, MIN_FACTOR, MAX_FACTOR),
	};
}

function causesOf(
	base: number,
	value: number,
	factors: ReturnType<typeof workEthicFactors>,
	trained: number,
): DevelopmentCauses {
	const rises = base > 0;
	const ethic = roundHalfEven(
		base * (rises ? factors.rise : factors.fall),
		SCALE,
	);
	const limited = rises
		? roundHalfEven(ethic * min(CEILING_SPAN, POINT - value), CEILING_SPAN)
		: roundHalfEven(ethic * (SCALE - trained), SCALE);
	return {
		age: base,
		workEthic: ethic - base,
		ceiling: rises ? limited - ethic : 0,
		training: rises ? 0 : limited - ethic,
	};
}

/** No rises without a club. Round the lost practice apart from age (L3). */
function yearlyCauses(
	input: DevelopmentInput,
	key: PlayerAttribute,
	curve: ReturnType<typeof ageChanges>,
	factors: ReturnType<typeof workEthicFactors>,
) {
	const group = groupOf.get(key);
	if (!group) return undefined;
	const value = input.attributes[key];
	if (!input.idle) return causesOf(curve[group], value, factors, input.trained);
	const trained = group === "mechanics" ? SOLO_QUEUE_TRAINING : 0;
	const aged = causesOf(min(0, curve[group]), value, factors, trained);
	if (!TEAM_PLAY.has(key)) return aged;
	const loss = roundHalfEven(POINT * factors.fall, SCALE);
	return {
		...aged,
		training: -POINT,
		workEthic: aged.workEthic + POINT - loss,
	};
}

/** Value and remainder after adding `change` hundredths, held within 0..100 (E5, E6). */
export function applyChange(value: number, remainder: number, change: number) {
	const total = remainder + change;
	const steps = idiv(total, POINT);
	const shown = clamp(value + steps, 0, POINT);
	const rest = total - steps * POINT;
	const past = (shown === POINT && rest > 0) || (shown === 0 && rest < 0);
	return { value: shown, remainder: past ? 0 : rest };
}

/**
 * A player's yearly development by age (plan 16, E1–E9): the group curve at
 * the effective age, scaled by work ethic, the ceiling and training. No
 * randomness (D2); the variety comes from the own peak and the work ethic.
 */
export function developPlayer(input: DevelopmentInput): Development {
	if (
		!Number.isSafeInteger(input.trained) ||
		input.trained < 0 ||
		input.trained > MAX_TRAINED
	) {
		throw new RangeError(`Trained share must be 0..5000, got ${input.trained}`);
	}
	const curve = ageChanges(effectiveAge(input));
	const factors = workEthicFactors(input.attributes.workEthic);
	const attributes = { ...input.attributes };
	const remainders: Partial<Record<PlayerAttribute, number>> = {};
	const causes: Partial<Record<PlayerAttribute, DevelopmentCauses>> = {};
	for (const key of PLAYER_ATTRIBUTES) {
		const before = input.remainders[key] ?? 0;
		const value = input.attributes[key];
		const found = yearlyCauses(input, key, curve, factors);
		const change = found
			? found.age + found.workEthic + found.ceiling + found.training
			: 0;
		const next = applyChange(value, before, change);
		attributes[key] = next.value;
		if (next.remainder !== 0) remainders[key] = next.remainder;
		if (found && change !== 0) causes[key] = found;
	}
	return {
		attributes,
		remainders,
		level: levelAfter(input.role, input.level, input.attributes, attributes),
		causes,
	};
}
