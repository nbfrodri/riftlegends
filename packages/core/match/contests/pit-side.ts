import type { Side } from "@rift-legends/contracts";
import type { MatchCause } from "../cause-keys";

type Pit = "grub" | "dragon" | "herald" | "baron" | "elder";

/**
 * The side whose half of the map a pit favours and its points in the pit's
 * contests (#363). From the pro of 2026 (K47): blue takes the grubs and the
 * herald far more often and red the dragons; the baron pit favours no side.
 * Balance constants, calibrated with K47 on three seed blocks.
 */
export const PIT_SIDE: Record<
	Pit,
	{ readonly side: Side; readonly points: number } | undefined
> = {
	grub: { side: "blue", points: 1_000_000 },
	dragon: { side: "red", points: 400_000 },
	herald: { side: "blue", points: 1_000_000 },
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
