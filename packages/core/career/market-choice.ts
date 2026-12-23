import type { MarketNegotiation } from "@rift-legends/contracts";
import type { Career } from "./career";
import { answered, answeredBack } from "./market-answers";
import { inTurn, type MarketStep } from "./market-deals";

/**
 * A free person, player or staff, answers every offer at once (plan 17, P7):
 * the others are turned down, each with its reasons, and then the chosen one
 * is asked. Without a `choice`, each gets its own answer.
 */
export function answerAll<T extends MarketNegotiation>(
	career: Career,
	offers: readonly T[],
	{
		by,
		choice,
		decisions,
		ask,
	}: {
		readonly by: "player" | "staff";
		readonly choice: string | null;
		readonly decisions: readonly {
			readonly id: string;
			readonly components?: unknown;
		}[];
		readonly ask: (career: Career, offer: T) => MarketStep;
	},
): MarketStep {
	const chosen = offers.find(({ offerId }) => offerId === choice);
	if (!chosen) return inTurn(career, offers, ask);
	const refused = inTurn(
		career,
		offers.filter((offer) => offer !== chosen),
		(now, offer) => {
			const own = decisions.find(({ id }) => id === offer.offerId);
			const details = own?.components ? { components: own.components } : {};
			return {
				career: answeredBack(now, offer),
				facts: [answered(offer, by, "reject", details)],
			};
		},
	);
	const signed = ask(refused.career, chosen);
	return { career: signed.career, facts: [...refused.facts, ...signed.facts] };
}
