import type { Champion } from "../../content/content-index";
import { SCALE } from "../../math/fixed";
import type { AiContext } from "../context";

/**
 * What saving a strong champion for later games of a fearless series is
 * worth, for every candidate of one decision.
 */
export function fearlessReserveFor(ctx: AiContext) {
	if (
		ctx.fearless === "off" ||
		ctx.wins.some((wins) => wins + 1 >= ctx.winsNeeded)
	)
		return () => 0;
	const remainingGames = 2 * ctx.winsNeeded - 1 - ctx.game;
	const points = -remainingGames * SCALE;
	return (candidate: Champion) =>
		candidate.positions.some((p) => p.tier === "S" || p.tier === "S+")
			? points
			: 0;
}
