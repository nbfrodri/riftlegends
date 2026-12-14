import type { AiContent } from "@rift-legends/contracts";

// The kind rule alone, with no other core import, so the data pipeline can
// load it under plain node (`pipeline.ts`) and count the pros by kind (E6).

/**
 * What a champion does in a game, for its kills and damage (plan 08, #326):
 * one kind per champion, the first that fits in this order.
 */
export const CHAMPION_KINDS = [
	"enchanter",
	"tank",
	"carry",
	"engage",
	"mage",
	"assassin",
] as const;
export type ChampionKind = (typeof CHAMPION_KINDS)[number];

type Champion = Pick<
	AiContent["champions"][number],
	"damage" | "archetypes" | "kit"
>;

/** The kind of a champion, or `null` when there is no champion data. */
export function championKind(
	champion: Champion | undefined,
): ChampionKind | null {
	if (!champion) return null;
	const has = (archetype: Champion["archetypes"][number]) =>
		champion.archetypes.includes(archetype);
	if (champion.damage === "utility" || champion.kit?.includes("enchanter"))
		return "enchanter";
	if (has("tank")) return "tank";
	if (has("carry") || has("hypercarry")) return "carry";
	if (has("engage")) return "engage";
	if (champion.damage === "magic") return "mage";
	return "assassin";
}
