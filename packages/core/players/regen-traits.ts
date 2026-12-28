import type {
	AiContent,
	PlayerNature,
	PositionMastery,
	Role,
} from "@rift-legends/contracts";
import {
	natureProblem,
	PLAYER_NATURES,
} from "@rift-legends/contracts/player-natures";
import { ROLES } from "@rift-legends/contracts/roles";
import { idiv } from "../math/int";
import { int, weighted } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import type { Attributes } from "./level";

// What the pros of each position are like, as odds for a regen: the natures of
// plan 40 (§3) and the pairs of positions of plan 50 (§3).

type Champion = AiContent["champions"][number];
export type Nature = NonNullable<AiContent["players"][number]["nature"]>;

/** Real players of each position by their primary nature (plan 40, §3). */
const NATURES: Readonly<Record<Role, Partial<Record<PlayerNature, number>>>> = {
	top: {
		star: 14,
		weakside: 8,
		playmaker: 4,
		scaling: 5,
		teamfighter: 17,
		specialist: 15,
		versatile: 9,
	},
	jungle: {
		star: 13,
		weakside: 4,
		aggressive: 17,
		calculated: 21,
		teamfighter: 14,
	},
	mid: {
		star: 10,
		weakside: 1,
		aggressive: 16,
		calculated: 14,
		teamfighter: 8,
		specialist: 13,
		versatile: 13,
	},
	bot: {
		star: 14,
		weakside: 5,
		aggressive: 17,
		calculated: 11,
		playmaker: 6,
		scaling: 5,
		teamfighter: 12,
	},
	support: {
		aggressive: 19,
		calculated: 22,
		playmaker: 10,
		protector: 9,
		teamfighter: 15,
	},
};
const SECONDARY_NATURE_PERCENT = 20;

/** A nature nothing points to weighs this, and the strongest lean, half of it. */
const NEUTRAL_LEAN = 24;
const STRONGEST_LEAN = 12;

const PLAY_KINDS: readonly string[] = ["engage", "pick", "hook", "dive"];
const PEEL_KINDS: readonly string[] = ["peel", "enchanter"];

/** From −12, all his mains protect, to 12, all of them look for plays. */
function engageLean(mains: readonly Champion[]) {
	const sides = mains.map(({ archetypes, kit = [] }) => {
		const kinds: string[] = [...archetypes, ...kit];
		const has = (list: readonly string[]) =>
			Number(kinds.some((kind) => list.includes(kind)));
		return has(PLAY_KINDS) - has(PEEL_KINDS);
	});
	const total = sides.reduce((sum, side) => sum + side, 0);
	return mains.length ? idiv(total * STRONGEST_LEAN, mains.length) : 0;
}

/**
 * How far his attributes point to each nature, from −12 to 12: the axes with
 * which the pipeline estimates the ones of players without games (plan 40).
 */
function leans(
	role: Role,
	noise: Attributes,
	mains: readonly Champion[],
): Record<PlayerNature, number> {
	const resources = noise.lanes + noise.farming;
	const risk = -2 * noise.positioning;
	const plays =
		role === "support" ? engageLean(mains) : noise.roaming - noise.farming;
	const pool = 2 * noise.versatility;
	return {
		star: resources,
		weakside: -resources,
		aggressive: risk,
		calculated: -risk,
		playmaker: plays,
		scaling: -plays,
		protector: -plays,
		teamfighter: 2 * noise.mechanics,
		specialist: -pool,
		versatile: pool,
	};
}

/**
 * A nature as common as among the pros of his position, leaning on what he is
 * better or worse at than expected: `noise`, from −6 to 6 in each attribute.
 */
export function drawNature(
	rng: Rng,
	role: Role,
	noise: Attributes,
	mains: readonly Champion[],
): Nature {
	const lean = leans(role, noise, mains);
	const draw = (allowed: (nature: PlayerNature) => boolean) => {
		const weights = PLAYER_NATURES.map((nature) =>
			allowed(nature)
				? (NATURES[role][nature] ?? 0) * (NEUTRAL_LEAN + lean[nature])
				: 0,
		);
		return PLAYER_NATURES[weighted(rng, weights)] as PlayerNature;
	};
	const primary = draw(() => true);
	if (int(rng, 0, 99) >= SECONDARY_NATURE_PERCENT) return { primary };
	const secondary = draw((nature) => !natureProblem(role, primary, nature));
	return { primary, secondary };
}

/** Pros who played both positions of a pair (plan 50, §3); jungle and ADC, none. */
const PAIRS: readonly (readonly [Role, Role, number])[] = [
	["mid", "top", 17],
	["bot", "support", 10],
	["mid", "bot", 6],
	["jungle", "support", 6],
	["mid", "support", 4],
	["top", "support", 3],
	["jungle", "top", 3],
	["jungle", "mid", 3],
	["top", "bot", 2],
];
const SECOND_ROLE_PERCENT = 10;
const SECOND_ROLE_MASTERY = { min: 40, max: 60 } as const;

const prosWho = (main: Role, other: Role) =>
	PAIRS.find(
		([a, b]) => (a === main && b === other) || (a === other && b === main),
	)?.[2] ?? 0;

/** The other position one regen of ten is born with (plan 50, G1). */
export function drawSecondRole(
	rng: Rng,
	main: Role,
): PositionMastery | undefined {
	if (int(rng, 0, 99) >= SECOND_ROLE_PERCENT) return undefined;
	const role = ROLES[
		weighted(
			rng,
			ROLES.map((other) => prosWho(main, other)),
		)
	] as Role;
	const { min, max } = SECOND_ROLE_MASTERY;
	return { role, mastery: int(rng, min, max) };
}
