import {
	CONTRACT_VERSION,
	type QueryKind,
	type QueryParams,
} from "@rift-legends/contracts";
import { useMemo } from "react";
import { useCareerSession } from "../careers/career-session";
import { useCoreQuery } from "../core";
import type { DatabasePlayer } from "../database/database-filters";
import { marketRows } from "../market-rows";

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

/** The players with what the market says of each, once it answers. */
export function useMarketRows(players: readonly DatabasePlayer[]) {
	const { data, error } = useMarketQuery("market.players", {});
	const rows = useMemo(() => marketRows(players, data ?? []), [players, data]);
	return { rows, ready: data !== undefined, error };
}
