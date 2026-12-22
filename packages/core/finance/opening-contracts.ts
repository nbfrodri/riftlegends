import {
	type PlayerAttribute,
	type PlayerContract,
	playerContract,
	type Role,
	type StaffContract,
	type StaffMember,
	staffContract,
} from "@rift-legends/contracts";
import type { ContractEnd } from "@rift-legends/contracts/real-contract-ends";
import { leagueFinances } from "../content/league-finances";
import { times } from "../market/factors";
import { staffMarketValue } from "../market/staff-value";
import { withSigningBuyout } from "../market/transfer";
import { playerValueAtPeak } from "../market/value";
import { max } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";

// Plan 30, C3 and T5 (#1609): the contracts of the first day of a career. The
// wages of real people are not public, so they come from the market value and
// follow the content without a second copy of the figures.

interface OpeningPlayer {
	readonly id: string;
	readonly team: string;
	readonly role: Role;
	readonly level: number;
	readonly attributes: Readonly<Record<PlayerAttribute, number>>;
	readonly birthDate?: string | undefined;
	readonly sub?: boolean | undefined;
}

export interface OpeningContent {
	readonly season: number;
	readonly players: readonly OpeningPlayer[];
	readonly staff: readonly StaffMember[];
	readonly teams: readonly {
		readonly id: string;
		readonly league: string;
		readonly seed: number;
	}[];
	readonly ends: {
		readonly players: readonly ContractEnd[];
		readonly staff: readonly ContractEnd[];
	};
}

const NO_TITLES = { league: 0, international: 0 };
/** The own peak is hidden, so a contract must not give it away. */
const NEUTRAL_PEAK = 0;

/** The known last season with this team, or null. */
function endsIn(season: number, ends: readonly ContractEnd[]) {
	const known = new Map(
		ends.map(({ id, team, untilSeason }) => [
			JSON.stringify([id, team]),
			untilSeason,
		]),
	);
	return ({ id, team }: { readonly id: string; readonly team: string }) => {
		const until = known.get(JSON.stringify([id, team]));
		return until !== undefined && until >= season ? until : null;
	};
}

/** One contract per person, in the order of the content. */
export function openingContracts(content: OpeningContent): {
	players: PlayerContract[];
	staff: StaffContract[];
} {
	const { season, players, staff } = content;
	const leagues = new Map(content.teams.map(({ id, league }) => [id, league]));
	const leagueOf = (team: string) => {
		const league = leagues.get(team);
		if (league === undefined) throw new RangeError(`${team} has no league`);
		return league;
	};
	const today = `${season}-01-15`;
	const medians = roleMedianAges(players, today);
	const playerEnd = endsIn(season, content.ends.players);
	const staffEnd = endsIn(season, content.ends.staff);
	const terms = (league: string, value: number, end: number | null) => {
		const { minimumSalary, salaryShare } = leagueFinances(league);
		return {
			salary: max(minimumSalary, times(value, salaryShare)),
			// Most known contracts end with the season.
			untilSeason: end ?? season,
			estimated: ["salary", "buyout", ...(end === null ? ["untilSeason"] : [])],
		};
	};
	return {
		players: players.map((player) => {
			const league = leagueOf(player.team);
			const { value } = playerValueAtPeak(
				{
					id: player.id,
					role: player.role,
					level: player.level,
					attributes: player.attributes,
					remainders: {},
					age: developmentAge(player, today, medians).age,
					league,
					form: null,
					titles: NO_TITLES,
				},
				NEUTRAL_PEAK,
			);
			const contract = playerContract(season).parse({
				player: player.id,
				...terms(league, value, playerEnd(player)),
			});
			return withSigningBuyout(contract, season, value);
		}),
		staff: staff.map((member) => {
			const league = leagueOf(member.team);
			const { value } = staffMarketValue({
				member,
				position: null,
				league,
				titles: NO_TITLES,
			});
			const contract = staffContract(season).parse({
				staff: member.id,
				...terms(league, value, staffEnd(member)),
			});
			return withSigningBuyout(contract, season, value);
		}),
	};
}
