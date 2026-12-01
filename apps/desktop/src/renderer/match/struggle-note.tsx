import type { MatchEvent } from "@rift-legends/contracts";

/** Who felt the pressure in a contest (plan 08, P9; #769). */
export function StruggleNote(_: {
	event: Pick<MatchEvent, "side" | "struggled">;
}) {
	return null;
}
