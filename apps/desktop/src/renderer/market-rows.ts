import type { MarketPlayers, MoneyRange } from "@rift-legends/contracts";
import type { DatabasePlayer } from "./database/database-filters";

// What a career's market adds to each player of the content (plan 17, J1).

export type MarketTerms = MarketPlayers[number];

/** What it says of anybody, player or staff. */
export type ListedTerms = Pick<MarketTerms, "status" | "contract" | "value">;

/** Without `market` outside a career, and until its query answers. */
export type MarketRow = DatabasePlayer & { readonly market?: MarketTerms };

/** The players in their order, each with what the market says of them. */
export function marketRows(
	players: readonly DatabasePlayer[],
	terms: readonly MarketTerms[],
): readonly MarketRow[] {
	const byId = new Map<string, MarketTerms>(
		terms.map((row) => [row.player, row]),
	);
	return players.map((player) => {
		const market = byId.get(player.id);
		return market ? { ...player, market } : player;
	});
}

/** What a value sorts and filters by: only its range is known (U7). */
export const valueCentre = ({ min, max }: MoneyRange) => (min + max) / 2;
