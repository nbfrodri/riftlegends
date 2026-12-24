import type {
	MarketNegotiation,
	PlayerContract,
	StaffContract,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import type { ClubFinances, MarketOffer } from "../finance/limits";
import { boardLimits } from "../finance/season-finances";
import { clubContracts } from "./contracts";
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

/** What `team` can still commit, or `null` for a club without a budget. */
export function clubFinances(
	{ career, season }: Pick<MarketState, "career" | "season">,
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
