import type { MatchEvent, Side } from "@rift-legends/contracts";

/** The resources of the players of a contest, as the event records them. */
export type Resources = Pick<MatchEvent, "spent" | "onCooldown">;

/** The ultimates' list and the spells' of each side, or nothing when both are empty. */
export function joined<T, U>(
	ults: Record<Side, T[]> | undefined,
	spells: Record<Side, U[]>,
): Record<Side, (T | U)[]> | undefined {
	const blue = [...(ults?.blue ?? []), ...spells.blue];
	const red = [...(ults?.red ?? []), ...spells.red];
	return blue.length + red.length > 0 ? { blue, red } : undefined;
}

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
