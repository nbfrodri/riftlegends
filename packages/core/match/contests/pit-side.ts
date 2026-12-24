import type { Side } from "@rift-legends/contracts";
import type { MatchCause } from "../cause-keys";
import { dragonVengeance } from "../drakes";
import type { MatchState } from "../state";

type Pit = "grub" | "dragon" | "herald" | "baron" | "elder";

/**
 * The side whose half of the map a pit favours and its points in the pit's
 * contests (#363). From the pro of 2026 (K43): blue takes the grubs and the
 * herald far more often and red the dragons; the baron pit favours no side.
 * Balance constants, set for the pros' edge in 16,000 games of the real pool,
 * where the gold and the drafts dilute them most (#1869), and checked with K43
 * on three seed blocks.
 */
export const PIT_SIDE: Record<
	Pit,
	{ readonly side: Side; readonly points: number } | undefined
> = {
	grub: { side: "blue", points: 2_500_000 },
	dragon: { side: "red", points: 1_200_000 },
	herald: { side: "blue", points: 2_400_000 },
	baron: undefined,
	elder: undefined,
};

/** The cause the pit's side adds to the contest for `kind`, by side. */
export function pitSide(kind: Pit): Partial<Record<Side, MatchCause>> {
	const favoured = PIT_SIDE[kind];
	return favoured
		? { [favoured.side]: { key: "pitSide", points: favoured.points } }
		: {};
}

/**
 * What the pit of `kind` itself adds to every contest for it, by side, in its
 * own one or after a won fight: the side of the map it is on (#363) and, at a
 * dragon, its vengeance; the elder has none (#912).
 */
export function pitCauses(
	state: MatchState,
	kind: Pit,
): Record<Side, MatchCause[]> {
	const favoured = pitSide(kind);
	const of = (side: Side): MatchCause[] => [
		...(favoured[side] ? [favoured[side]] : []),
		...(kind === "dragon"
			? dragonVengeance(state.context.rules.drakes, state[side].drakes)
			: []),
	];
	return { blue: of("blue"), red: of("red") };
}
