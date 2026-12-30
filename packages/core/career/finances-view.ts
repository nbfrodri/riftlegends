import type { CareerFinances } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { type ClubFinances, inForce } from "../finance/limits";
import { requestedAmount } from "../finance/request";
import { adjustmentsOf, grantedTo } from "../finance/season-finances";
import type { CareerState } from "./career";
import { askableBase } from "./finances";
import { clubFinances, roomOf, seasonWages } from "./market-budget";

// The money of the user's club as its screens tell it (plan 30, U1).

/** The season's money by kind. */
function movedByKind(moves: ClubFinances["moves"]): CareerFinances["moved"] {
	const moved = { sale: 0, transfer: 0, buyout: 0, release: 0 };
	for (const { kind, amount } of moves) moved[kind] += amount;
	return moved;
}

/** The `career.finances` query: the money of the user's club (B2, U1). */
export function financesView({ career }: CareerState): CareerFinances | null {
	const season = career?.season.season;
	if (!career?.finances || !season || career.sacked) return null;
	const { team, finances } = career;
	const budget = finances.clubs.get(team)?.budget;
	const league = season.graph.teams.get(team)?.competition;
	const club = clubFinances({ career, season }, team);
	if (!budget || !club || league === undefined) return null;
	const { income, transferBudget, wageCap } = budget;
	const base = askableBase(career);
	const adjusted = adjustmentsOf(finances, team).map((adjustment) => {
		const decision = career.dilemmas.past.find(
			({ id }) => id === adjustment.dilemma,
		);
		return {
			...adjustment,
			...(decision && { situation: decision.situation }),
		};
	});
	return {
		season: finances.season,
		team,
		income,
		transferBudget: {
			value: club.transferBudget,
			parts: { ...transferBudget.parts, granted: grantedTo(finances, team) },
		},
		wageCap: { ...wageCap, value: club.wageCap },
		...(adjusted.length && { adjusted }),
		wages: seasonWages(club),
		contracts: inForce(club.contracts, club.season),
		moved: movedByKind(club.moves),
		...roomOf(club, leagueFinances(league)),
		request: finances.request,
		canAsk: base === null ? null : requestedAmount(base),
	};
}
