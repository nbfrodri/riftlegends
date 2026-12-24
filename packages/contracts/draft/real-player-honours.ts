import { z } from "zod";
import { realHonours } from "../player-honours.ts";
import { leaguepediaProvenance } from "./real-contract-ends.ts";

// Plan 27, R1 and R4 (#1714, #1721): `content/real/player-honours.json`, what
// each real player won since 2011, written by `pnpm data:honours`.

export type { HonourCompetition, RealHonours } from "../player-honours.ts";
export { AWARD_KINDS, type AwardKind } from "../player-honours.ts";

export const realPlayerHonours = realHonours.safeExtend({
	provenance: leaguepediaProvenance,
	/** The season in play, the last one asked for. */
	season: z.int().positive(),
});
export type RealPlayerHonours = z.output<typeof realPlayerHonours>;
