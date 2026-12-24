import {
	decidePlayerOffer,
	type PlayerOffer,
	type PlayerSituation,
} from "./decision";

interface Candidate {
	readonly id: string;
	readonly utility: number;
	readonly offer: Pick<PlayerOffer, "salary" | "sameRegion">;
}

/** The offer a free person takes among those good enough, or null (P7). */
export const bestOffer = (candidates: readonly Candidate[]) =>
	[...candidates].sort(
		(a, b) =>
			b.utility - a.utility ||
			b.offer.salary - a.offer.salary ||
			Number(b.offer.sameRegion) - Number(a.offer.sameRegion) ||
			(a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	)[0]?.id ?? null;

/**
 * P7. Keep each explanation in input order, even when the player stays free.
 * An offer from another league brings its own `window` index.
 */
export function chooseFreeAgentOffer(
	situation: PlayerSituation & { readonly current: null },
	offers: readonly (PlayerOffer & { readonly window?: number })[],
) {
	const candidates: Candidate[] = [];
	const decisions = offers.map((offer) => {
		const { window = situation.window } = offer;
		const decision = decidePlayerOffer({ ...situation, window }, offer);
		if (decision.answer === "accept")
			candidates.push({ id: offer.id, offer, utility: decision.utility });
		return { id: offer.id, ...decision };
	});
	return { choice: bestOffer(candidates), decisions };
}
