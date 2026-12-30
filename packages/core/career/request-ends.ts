import type { PlayerRequest } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import type { MarketStep } from "./market-deals";
import type { MarketState } from "./market-people";
import { refusalUpsets, windowOf, withMarket } from "./request-wishes";

// How a request ends (plan 17, R1 to R4; #1618), for the user's club and the
// AI's.

export const resolved = (
	{ player, kind }: PlayerRequest,
	answer: "accept" | "reject" | "expired" | "withdrawn",
): Emitted => ({ type: "player.requestResolved", player, kind, answer });

/** Ends `request`; `treated` is what it adds to how his club treats him. */
function close(
	career: Career,
	request: PlayerRequest,
	{
		treated,
		...end
	}: Partial<PlayerRequest> & {
		readonly status: "met" | "refused";
		readonly treated: 1 | -1 | -2;
	},
): Career {
	const { requests, treatment } = career.market;
	const { player } = request;
	return withMarket(career, {
		requests: requests.map((other) =>
			other === request ? { ...request, ...end } : other,
		),
		treatment: { ...treatment, [player]: (treatment[player] ?? 0) + treated },
	});
}

/**
 * Granted. A request to leave keeps the window it was met in, the one in
 * which taking him off the list would break the promise.
 */
export function meet(state: MarketState, request: PlayerRequest): MarketStep {
	const { window } = request.kind === "leave" ? windowOf(state) : request;
	return {
		career: close(state.career, request, { status: "met", window, treated: 1 }),
		facts: [resolved(request, "accept")],
	};
}

/** Denied, he is less attached to his club; if he wanted to leave, unsettled. */
export function refuse(
	career: Career,
	request: PlayerRequest,
	answer: "reject" | "expired",
): MarketStep {
	// A promise broken also loses what making it gained.
	const treated = request.status === "met" ? -2 : -1;
	const next = close(career, request, { status: "refused", treated });
	const { unsettled } = next.market;
	return {
		career: refusalUpsets(next, request)
			? withMarket(next, { unsettled: [...unsettled, request.player] })
			: next,
		facts: [resolved(request, answer)],
	};
}
