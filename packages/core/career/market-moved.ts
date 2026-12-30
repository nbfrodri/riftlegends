import type { Career } from "./career";
import type { Move } from "./history";

/**
 * Whoever changes club is not for sale there, nor unsettled by it (K3), and
 * forgets how it treated him.
 */
export function withoutMoved(
	market: Career["market"],
	moves: readonly Move[],
): Career["market"] {
	const gone = new Set(
		moves.flatMap(({ kind, person, from, to }) =>
			kind === "player" && from !== to ? [person] : [],
		),
	);
	if (!gone.size) return market;
	const stays = (id: string) => !gone.has(id);
	const treated = Object.entries(market.treatment);
	return {
		...market,
		listed: market.listed.filter(stays),
		unsettled: market.unsettled.filter(stays),
		extended: market.extended.filter(stays),
		treatment: Object.fromEntries(treated.filter(([id]) => stays(id))),
	};
}
