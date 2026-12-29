import type { MarketNegotiation } from "@rift-legends/contracts";
import type { Career } from "./career";
import { isUsers } from "./market-people";

/**
 * The open offers of the user's that `ends`, each with its mark: without it
 * they would never hear the no (plan 17, P8).
 */
export const missedOffers = (
	career: Career,
	ends: (offer: MarketNegotiation) => boolean,
) =>
	career.market.negotiations
		.filter(
			(offer) =>
				offer.status !== "over" && isUsers(career, offer.from) && ends(offer),
		)
		.map(({ asks: _, ...offer }) => ({
			...offer,
			status: "over" as const,
			lost: true as const,
		}));
