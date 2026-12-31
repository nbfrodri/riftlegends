import {
	CONTRACT_VERSION,
	type MarketOpinions,
	type MarketQuote,
	type MoneyRange,
	type QueryKind,
	type QueryParams,
} from "@rift-legends/contracts";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useCareerSession } from "../careers/career-session";
import { useCoreQueries, useCoreQuery } from "../core";
import type { DatabasePlayer } from "../database/database-filters";
import { marketRows } from "../market-rows";
import { shownRange } from "../money-range";
import { currency } from "../settings/currency";

// What the screens of a career read of its market (plan 17). Outside a career
// there is none, and nothing is asked.

const noFact = () => false;

/** The shared rules of these views say which facts change them. */
function useMarketQuery<K extends Extract<QueryKind, `market.${string}`>>(
	kind: K,
	params: QueryParams<K>,
	keepPrevious = false,
) {
	const sessionId = useCareerSession()?.session;
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind, sessionId: sessionId ?? 0, params },
		{ affectedBy: noFact, enabled: sessionId !== undefined, keepPrevious },
	);
}

export const useMarketOverview = () => useMarketQuery("market.overview", {});
export const useAppraisal = (person: QueryParams<"market.appraisal">) =>
	useMarketQuery("market.appraisal", person);
/**
 * How someone sees the user's club; `null` for a user without one. Hired, the
 * staff has another post, which is another question: meanwhile the view stays.
 */
export const useOutlook = (params: QueryParams<"market.outlook">) =>
	useMarketQuery("market.outlook", params, true);

/** What a player says of the offers for him, and what he asks for (#1620). */
export const useOpinions = (params: QueryParams<"market.opinions">) =>
	useMarketQuery("market.opinions", params);
/** The offers of the user's club, made and received. */
export const useNegotiations = () => useMarketQuery("market.negotiations", {});
/** Who negotiates for the user and within what (plan 30, D1 to D4). */
export const useMarketDirector = () => useMarketQuery("market.director", {});
/** Those that are over in this window. */
export const useClosedTalks = () => useMarketQuery("market.closed", {});
/** The searches of candidates; `null` for a user without a club. */
export const useSearches = () => useMarketQuery("market.searches", {});
/** Who has moved in the last window of each league. */
export const useMoves = () => useMarketQuery("market.moves", {});

/** The id of a player, as the queries that also take the staff want it. */
export type PlayerId = Extract<
	QueryParams<"market.opinions">,
	{ readonly player: string }
>["player"];

type Said = MarketOpinions["received"][number];

/** What each of these players says of the offers for him, by offer. */
export function useReceivedOpinions(players: readonly PlayerId[]) {
	const sessionId = useCareerSession()?.session ?? 0;
	const views = useCoreQueries(
		[...new Set(players)].map((player) => ({
			v: CONTRACT_VERSION,
			kind: "market.opinions" as const,
			sessionId,
			params: { player },
		})),
	);
	const isRead = views.every(({ data }) => data !== undefined);
	return {
		said: isRead
			? new Map<string, Said>(
					views.flatMap(({ data }) =>
						(data?.received ?? []).map((said) => [said.offerId, said] as const),
					),
				)
			: undefined,
		error: views.find(({ error }) => error)?.error ?? null,
	};
}

/** What an offer would leave the user's club, and why it cannot be made. */
export const useQuote = (offer: QueryParams<"market.quote">) =>
	useMarketQuery("market.quote", offer);

/** The form of the user's next offer for a player starts from this (#1886). */
export const useOpening = (params: QueryParams<"market.opening">) =>
	useMarketQuery("market.opening", params);

/**
 * The quote of an offer that keeps changing: the core gets one question at a
 * time, the next one is always about the last terms, and meanwhile the last
 * answer stays, with the terms it is of.
 */
export function useLiveQuote(offer: QueryParams<"market.quote">) {
	const [asked, setAsked] = useState(offer);
	const { data, isFetching, error } = useQuote(asked);
	const last = useRef<{ terms: typeof offer; quote: MarketQuote } | null>(null);
	if (data) last.current = { terms: asked, quote: data };
	const isLast = JSON.stringify(asked) === JSON.stringify(offer);
	if (!isLast && !isFetching) setAsked(offer);
	return { answer: last.current, error };
}

/**
 * The terms with their values as they are on screen, in the currency chosen:
 * what compares two of them must not know more.
 */
function useShownValues<T extends { readonly value: MoneyRange }>(
	terms: readonly T[] | undefined,
) {
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	return useMemo(
		() =>
			(terms ?? []).map((one) => ({
				...one,
				value: shownRange(one.value, shown),
			})),
		[terms, shown],
	);
}

/** What the market says of each one of the staff, once it answers. */
export function useStaffTerms() {
	const { data, error } = useMarketQuery("market.staff", {});
	return { terms: useShownValues(data), ready: data !== undefined, error };
}

/**
 * The players with what the market says of each, once it answers.
 */
export function useMarketRows(players: readonly DatabasePlayer[]) {
	const { data, error } = useMarketQuery("market.players", {});
	const terms = useShownValues(data);
	const rows = useMemo(() => marketRows(players, terms), [players, terms]);
	return { rows, ready: data !== undefined, error };
}
