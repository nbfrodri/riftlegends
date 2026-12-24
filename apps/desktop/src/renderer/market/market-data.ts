import {
	CONTRACT_VERSION,
	type QueryKind,
	type QueryParams,
} from "@rift-legends/contracts";
import { useMemo, useSyncExternalStore } from "react";
import { useCareerSession } from "../careers/career-session";
import { useCoreQuery } from "../core";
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
) {
	const sessionId = useCareerSession()?.session;
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind, sessionId: sessionId ?? 0, params },
		{ affectedBy: noFact, enabled: sessionId !== undefined },
	);
}

export const useMarketOverview = () => useMarketQuery("market.overview", {});
export const useMarketStaff = () => useMarketQuery("market.staff", {});
export const useAppraisal = (person: QueryParams<"market.appraisal">) =>
	useMarketQuery("market.appraisal", person);

/**
 * The players with what the market says of each, once it answers. Their values
 * are the ones on screen, in the currency chosen.
 */
export function useMarketRows(players: readonly DatabasePlayer[]) {
	const { data, error } = useMarketQuery("market.players", {});
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	const rows = useMemo(
		() =>
			marketRows(
				players,
				(data ?? []).map((terms) => ({
					...terms,
					value: shownRange(terms.value, shown),
				})),
			),
		[players, data, shown],
	);
	return { rows, ready: data !== undefined, error };
}
