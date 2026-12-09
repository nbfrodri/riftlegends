import type { MatchEvent } from "@rift-legends/contracts";

/** The resources of the players of a contest, as the event records them. */
export type Resources = Pick<MatchEvent, "spent" | "onCooldown">;

/** The fields of an event about the resources of a contest, when it has any. */
export const used = ({
	spent,
	onCooldown,
}: {
	readonly spent?: Resources["spent"] | undefined;
	readonly onCooldown?: Resources["onCooldown"] | undefined;
}) => ({
	...(spent ? { spent } : {}),
	...(onCooldown ? { onCooldown } : {}),
});
