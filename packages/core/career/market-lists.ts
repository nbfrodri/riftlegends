import {
	type MarketPlayers,
	type MarketStaff,
	playerId,
} from "@rift-legends/contracts";
import { transferTerms } from "../market/transfer";
import type { Career, CareerState } from "./career";
import { appraiserOf, viewedMarket } from "./market-appraisal";
import {
	contractOf,
	everyone,
	leagueValuing,
	type MarketState,
} from "./market-people";
import { valueIn } from "./market-value";
import { everyStaff, staffContractOf, staffValue } from "./staff-people";

// The people of the market (plan 17, market screen, Q4 and Q5; #1881): what
// `content.database` does not say of them.

/**
 * `list` of a career's market, kept for as long as that state of the career
 * is: valuing everybody is what costs, and the views are asked for again.
 */
function perState<Row>(list: (state: MarketState) => readonly Row[]) {
	const known = new WeakMap<Career, readonly Row[]>();
	return (state: CareerState): readonly Row[] => {
		const market = viewedMarket(state);
		if (!market) return [];
		const rows = known.get(market.career) ?? list(market);
		known.set(market.career, rows);
		return rows;
	};
}

type Signed = MarketPlayers[number]["contract"];

/** Whether they have a club, and the contract they signed with it. */
function standing(
	team: string | null,
	contract: Career["contracts"][number] | undefined,
): { status: "club" | "free"; contract: Signed } {
	if (team === null) return { status: "free", contract: null };
	return {
		status: "club",
		contract: contract
			? {
					salary: contract.salary,
					untilSeason: contract.untilSeason,
					buyout: contract.buyout ?? null,
					estimated: contract.estimated,
				}
			: null,
	};
}

/** A club the season does not play has no league to value its people by. */
const plays =
	({ season }: MarketState) =>
	({ team }: { readonly team: string | null }) =>
		team === null || season.graph.teams.has(team);

/** The `market.players` query. */
export const marketPlayers = perState((state): MarketPlayers => {
	const { career, season } = state;
	const appraise = appraiserOf(state);
	const listed = new Set<string>(career.market.listed);
	return everyone(season)
		.filter(plays(state))
		.map((person) => {
			const player = { ...person, id: playerId.parse(person.id) };
			const contract = contractOf(state, player.id);
			const league = leagueValuing(state, player, career.team);
			const value = appraise(player.id, valueIn(state, player, league));
			// Worked out from the range, the price tells nothing the range does not.
			const priceAt = (worth: number) =>
				transferTerms(contract ?? null, season.year, worth).price;
			const [min, max] = [priceAt(value.min), priceAt(value.max)];
			return {
				player: player.id,
				...standing(player.team, contract),
				...(listed.has(player.id) && { status: "listed" as const }),
				value,
				price: min === null || max === null ? null : { min, max },
				personality: player.personality,
			};
		});
});

/** The `market.staff` query (plan 29, hiring). */
export const marketStaff = perState((state): MarketStaff => {
	const appraise = appraiserOf(state);
	return everyStaff(state)
		.filter(plays(state))
		.map((member) => ({
			staff: member.id,
			...standing(member.team, staffContractOf(state, member.id)),
			value: appraise(member.id, staffValue(state, member)),
		}));
});
