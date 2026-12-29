import {
	type MarketPlayers,
	type MarketStaff,
	playerId,
} from "@rift-legends/contracts";
import { transferTerms } from "../market/transfer";
import { hostsStream, popularity } from "../players/popularity";
import type { Career, CareerState } from "./career";
import { freeSpell } from "./club-years";
import { appraiserOf, viewedMarket } from "./market-appraisal";
import {
	contractOf,
	everyone,
	leagueOf,
	leagueValuing,
	type MarketState,
	playsIn,
} from "./market-people";
import { valueIn } from "./market-value";
import { careerRecords, NO_ROWS } from "./player-record";
import { residencyOf } from "./residency";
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

/** The `market.players` query. */
export const marketPlayers = perState((state): MarketPlayers => {
	const { career, season } = state;
	const appraise = appraiserOf(state);
	let records: ReturnType<typeof careerRecords>;
	function activityOf(id: string) {
		records ??= careerRecords(career, career.recordRows?.() ?? NO_ROWS);
		const past = records?.(id);
		return past && hostsStream(popularity(past.record).points)
			? ("streaming" as const)
			: ("soloq" as const);
	}
	const listed = new Set<string>(career.market.listed);
	const ownLeague = leagueOf(state, career.team);
	return everyone(season)
		.filter((person) => playsIn(state, person))
		.map((person) => {
			const player = { ...person, id: playerId.parse(person.id) };
			const spell = freeSpell(career, player.id, season.year);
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
				...(spell && {
					freeAgent: { ...spell, activity: activityOf(player.id) },
				}),
				...(listed.has(player.id) && { status: "listed" as const }),
				value,
				price: min === null || max === null ? null : { min, max },
				personality: player.personality,
				residency: residencyOf(state, player.id, ownLeague),
			};
		});
});

/** The `market.staff` query (plan 29, hiring). */
export const marketStaff = perState((state): MarketStaff => {
	const appraise = appraiserOf(state);
	return everyStaff(state)
		.filter((member) => playsIn(state, member))
		.map((member) => ({
			staff: member.id,
			...standing(member.team, staffContractOf(state, member.id)),
			value: appraise(member.id, staffValue(state, member)),
		}));
});
