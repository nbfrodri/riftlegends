import type {
	CareerFinances,
	MarketOutlook,
	MarketOverview,
	QueryParams,
} from "@rift-legends/contracts";
import {
	useCareerSession,
	useSeasonYear,
} from "../../../careers/career-session";
import { useFinances } from "../../../careers/finances";
import { useTeamNames } from "../../../competition/season";
import {
	useMarketOverview,
	useMarketRows,
	useOutlook,
} from "../../../market/market-data";
import type { MarketRow, MarketTerms } from "../../../market-rows";
import type { DatabasePlayer } from "../../database-filters";

// What the contract in a card reads (plan 17, F1 to F3; #1885).

export type Factor = MarketOutlook["reasons"][number]["factor"];
export type Reason = MarketOutlook["reasons"][number];

/** The user's club, and what it can do in the market. */
export interface Club {
	readonly id: string;
	readonly name: string;
	readonly outlook: MarketOutlook;
	readonly overview: MarketOverview;
	readonly finances: CareerFinances;
}

/** What the wheel is of, when it is not how he is now (#1620). */
export type Matter =
	| {
			/** An offer: the reasons are of its terms. */
			readonly kind: "offer";
			readonly salary: number;
			readonly years: number;
			/** Whether another club makes it for a player of the user's. */
			readonly received: boolean;
	  }
	/** What he asks his club for: he sees it as if he were free to choose. */
	| { readonly kind: "request"; readonly ignoredAmbition: boolean };

export interface ContractFile {
	readonly matter?: Matter;
	readonly player: MarketRow & { readonly market: MarketTerms };
	/** Whose he is for the user; without a club, everybody is another's. */
	readonly whose: "own" | "other" | "free";
	/** `null` for a user without one, who only looks (F2). */
	readonly club: Club | null;
	/** The year of the season in play. */
	readonly season: number;
	/** Every player of the career. */
	readonly rows: readonly MarketRow[];
	readonly teamName: (id: string) => string;
}

export function useContract(
	{ id }: DatabasePlayer,
	players: readonly DatabasePlayer[],
): { file: ContractFile | undefined; error: Error | null } {
	const session = useCareerSession()?.session ?? 0;
	const season = useSeasonYear() ?? 0;
	const teamName = useTeamNames(session);
	const { rows, error } = useMarketRows(players);
	const outlook = useOutlook({
		player: id as QueryParams<"market.outlook">["player"],
	});
	const overview = useMarketOverview();
	const finances = useFinances(session);
	const failed =
		error ?? outlook.error ?? overview.error ?? finances.error ?? null;
	const row = rows.find((other) => other.id === id);
	if (
		failed ||
		!row?.market ||
		outlook.data === undefined ||
		overview.data === undefined ||
		finances.data === undefined
	)
		return { file: undefined, error: failed };
	const club = outlook.data &&
		overview.data &&
		finances.data && {
			id: finances.data.team,
			name: teamName(finances.data.team),
			outlook: outlook.data,
			overview: overview.data,
			finances: finances.data,
		};
	const player = { ...row, market: row.market };
	return {
		file: {
			player,
			whose:
				player.market.status === "free"
					? "free"
					: player.team === club?.id
						? "own"
						: "other",
			club,
			season,
			rows,
			teamName,
		},
		error: null,
	};
}
