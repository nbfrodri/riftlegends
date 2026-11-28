import { SCALE } from "../../math";
import type { indexContent } from "../content-index";

export function synergy(
	partners: ReadonlyMap<string, number> | undefined,
	picks: readonly string[],
	bans: readonly (string | null)[],
): number {
	if (!partners) return 0;
	let sum = 0;
	for (const id of picks) {
		if (!bans.includes(id)) sum += (partners.get(id) ?? 0) * SCALE;
	}
	return sum;
}

/**
 * `synergy` of every champion with the same picks and bans: the picks are
 * looked up once, and each champion reads its partners by slot.
 */
export function synergyWith(
	index: ReturnType<typeof indexContent>,
	picks: readonly string[],
	bans: readonly (string | null)[],
): (champion: string) => number {
	const slots: number[] = [];
	for (const id of picks) {
		const slot = index.slots.get(id);
		if (slot !== undefined && !bans.includes(id)) slots.push(slot);
	}
	return (champion) => {
		const row = slots.length ? index.synergyRows.get(champion) : undefined;
		if (!row) return 0;
		let sum = 0;
		for (const slot of slots) sum += row[slot] as number;
		return sum;
	};
}
