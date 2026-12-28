import type { ClubDecision, MarketMoves } from "@rift-legends/contracts";
import { NEEDS } from "../club-ai/signing";
import type { Fact } from "../server/dispatcher";
import type { CareerState } from "./career";
import { viewedMarket } from "./market-appraisal";
import {
	byNewest,
	currentWindows,
	type MarketFactOf,
	type OfferMade,
	readLog,
} from "./market-log";

// Who has joined and left each club in this window, and why (plan 17, V1;
// #1888).

type Reason = MarketMoves["moves"][number]["reason"];

const GROUNDS = [
	["need", "upgrade"],
	["level", "upgrade"],
	["potential", "potential"],
	["experience", "experience"],
	["forSale", "forSale"],
] as const;

/** The one thing that says best why a club wanted him. */
function groundOf({ points }: ClubDecision): Reason["kind"] {
	if ((points.need ?? 0) >= NEEDS.vacancy || points.lastResort)
		return "vacancy";
	const grounds = GROUNDS.map(([factor, kind]) => ({
		kind,
		points: points[factor] ?? 0,
	}));
	const [first] = grounds.sort((a, b) => b.points - a.points);
	return first && first.points > 0 ? first.kind : "unknown";
}

function reasonOf(
	offer: OfferMade | undefined,
	clubAt: (position: number) => string,
): Reason {
	const plain = (kind: Reason["kind"]) => ({ kind, profile: null });
	if (!offer) return plain("unknown");
	// Only an AI club tells why it makes an offer, also the user's old one.
	if (!offer.decision && offer.from === clubAt(offer.position))
		return plain("yours");
	const { decision } = offer;
	const ground = decision ? groundOf(decision) : "unknown";
	const kind = offer.kind === "buyout" ? "clause" : ground;
	const { profile = "steady", points = 0 } = decision?.profile ?? {};
	// The least old of the veterans is no bet on the young.
	const isVeteran = profile === "youth" && points < 0;
	return {
		kind,
		profile: profile === "steady" || isVeteran ? null : profile,
	};
}

/** When the user sells, a higher bid follows the asking price. The club
 * chose whom to approach on its first offer, before the automatic raises. */
function withOriginalProfile(
	offer: OfferMade,
	previous?: OfferMade,
): OfferMade {
	const profile = previous?.decision?.profile;
	if (!profile || previous?.offerId !== offer.offerId || !offer.decision)
		return offer;
	return { ...offer, decision: { ...offer.decision, profile } };
}

/** Why a club did without someone: what its manager weighed, if it tells. */
function partingReason({
	type,
	decision,
}: MarketFactOf<"contract.expired" | "contract.released">): Reason {
	const isRelease = type === "contract.released";
	if (!decision)
		return { kind: isRelease ? "released" : "expired", profile: null };
	const { profile, points } = decision;
	const plain = Object.values(points).reduce((sum, part) => sum + part, 0);
	// Letting him go is the "no" of a renewal: the profile decided it if a
	// neutral manager would have renewed him. A release only keeps the one that
	// decided it (`toldAgainst`).
	const tips = profile && (isRelease || plain > 0);
	return {
		kind: isRelease ? "room" : "letGo",
		profile: tips ? profile.profile : null,
	};
}

/** `market.moves` (V1): who has joined and left each club. */
export function marketMoves(
	career: CareerState,
	rows: readonly Fact[],
): MarketMoves | null {
	const state = viewedMarket(career);
	if (!state) return null;
	const { graph } = state.season;
	const { facts, clubAt } = readLog(rows, state.career.team);
	const leagues = currentWindows(state).map(({ league, openDay }) => ({
		league,
		since: openDay,
	}));
	const since = new Map(leagues.map((own) => [own.league, own.since]));
	const offers = new Map<string, OfferMade>();
	const moves = facts.flatMap((fact): MarketMoves["moves"] => {
		if (fact.type === "market.offerMade" && fact.player !== undefined) {
			const key = JSON.stringify([fact.from, fact.player]);
			const raised = fact.round > 1 && fact.to === clubAt(fact.position);
			offers.set(
				key,
				raised ? withOriginalProfile(fact, offers.get(key)) : fact,
			);
		}
		if (fact.type === "market.transferred") {
			const { player, from, to, fee, day = null } = fact;
			const offer = offers.get(JSON.stringify([to, player]));
			const reason = reasonOf(offer, clubAt);
			return [{ player, from, to, fee, day, reason }];
		}
		if (fact.type !== "contract.expired" && fact.type !== "contract.released")
			return [];
		const { player, team: from, day = null } = fact;
		if (player === undefined) return [];
		const reason = partingReason(fact);
		return [{ player, from, to: null, fee: 0, day, reason }];
	});
	const isCurrent = ({ from, to, day }: MarketMoves["moves"][number]) =>
		[from, to].some((club) => {
			const league = club && graph.teams.get(club)?.competition;
			const start = league ? since.get(league) : undefined;
			return start !== undefined && (day ?? start) >= start;
		});
	return {
		year: state.season.year,
		leagues,
		moves: moves.filter(isCurrent).reverse().sort(byNewest),
	};
}
