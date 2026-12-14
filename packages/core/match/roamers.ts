import type { Role } from "@rift-legends/contracts";
import type { Lane } from "./map-state";

// Who roams where (plan 45, E6, D2; user 13-12): the one map the roams, the
// gank sets and K70 build on.

/** Who can roam into each lane: the mid to top and bot, the support to top and mid. */
export const ROAMERS: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["mid", "support"],
	mid: ["support"],
	bot: ["mid"],
};
