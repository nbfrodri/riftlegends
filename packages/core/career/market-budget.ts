import type {
	MarketNegotiation,
	PlayerContract,
	StaffContract,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { countingCap } from "../finance/budget";
import {
	type ClubFinances,
	limitsLeft,
	type MarketOffer,
	wagesOf,
} from "../finance/limits";
import { boardLimits } from "../finance/season-finances";
import type { Career } from "./career";
import { type ContractsHolder, clubContracts } from "./contracts";
import type { MarketState } from "./market-people";

// What a club of a career can still offer (plan 30, D1 to D3; #1617).

/** An unanswered offer as the limits reserve it (D3). */
function reserved(negotiation: MarketNegotiation, season: number): MarketOffer {
	const { kind, fee, salary, years } = negotiation;
	const terms = { salary, untilSeason: season + years - 1, estimated: [] };
	if ("staff" in negotiation) {
		const contract: StaffContract = { staff: negotiation.staff, ...terms };
		return kind === "sign" || kind === "renew"
			? { kind, contract }
			: { kind: "buyout", contract, fee };
	}
	const contract: PlayerContract = { player: negotiation.player, ...terms };
	return kind === "sign" || kind === "renew"
		? { kind, contract }
		: { kind, contract, fee };
}

/** Still waiting for the free agent or for the user: it holds its money. */
export const awaitsAnswer = ({ status }: MarketNegotiation) =>
	status === "interested" || status === "received";

/** What a club's limits read of a career and of its season. */
interface MoneyState {
	readonly career: ContractsHolder & Pick<Career, "finances" | "market">;
	readonly season: Pick<MarketState["season"], "year"> & {
		readonly graph: Pick<MarketState["season"]["graph"], "teams">;
	};
}

/** What `team` can still commit, or `null` for a club without a budget. */
export function clubFinances(
	{ career, season }: MoneyState,
	team: string,
): ClubFinances | null {
	const league = season.graph.teams.get(team)?.competition;
	const board = career.finances && boardLimits(career.finances, team);
	if (!board || league === undefined) return null;
	return {
		...board,
		season: season.year,
		rules: leagueFinances(league),
		contracts: clubContracts(career, team),
		// A career has no second divisions yet.
		academy: [],
		pending: career.market.negotiations
			.filter((offer) => offer.from === team && awaitsAnswer(offer))
			.map((offer) => reserved(offer, season.year)),
	};
}

/** What a club pays this season, players and staff (plan 30, H2). */
export function seasonWages({ contracts, season }: ClubFinances) {
	const of = (kind: "player" | "staff") =>
		wagesOf(
			contracts.filter((contract) => kind in contract),
			season,
		);
	const parts = { players: of("player"), staff: of("staff") };
	return { value: parts.players + parts.staff, parts };
}

/** What is left of each limit, as its offers read it, and what they hold. */
export function roomOf(
	club: ClubFinances,
	league: ReturnType<typeof leagueFinances>,
) {
	const { transfers, wages, leagueWages } = limitsLeft(club);
	const free = limitsLeft({ ...club, pending: [] });
	const leagueCap =
		league.salaryCap === undefined || leagueWages === undefined
			? null
			: {
					value: league.salaryCap,
					estimated: league.estimated.includes("salaryCap"),
					left: leagueWages,
				};
	return {
		left: { transfers, wages },
		reserved: {
			transfers: free.transfers - transfers,
			wages: free.wages - wages,
		},
		leagueCap,
		wageLimit: countingCap(
			{ cap: club.wageCap, left: wages },
			leagueCap && { cap: leagueCap.value, left: leagueCap.left },
		),
	};
}
