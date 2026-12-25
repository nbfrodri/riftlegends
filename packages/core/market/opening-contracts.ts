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
import { lineupsOf } from "../content/content-index";
import { leagueFinances } from "../content/league-finances";
import { max } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";
import { aiPositions, postOf } from "../staff/positions";
import { wageOf } from "./factors";
import { staffMarketValue } from "./staff-value";
import { withSigningBuyout } from "./transfer";
import { playerValueAtPeak } from "./value";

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
	}[];
	readonly ends: {
		readonly players: readonly ContractEnd[];
		readonly staff: readonly ContractEnd[];
	};
}

/**
 * The estimated wages leave out what each one had won: with it, champions
 * would start over what their board or their league allows (#2020).
 */
const NO_TITLES = { league: 0, international: 0 };
const NO_AWARDS = { leagueMvp: 0, allPro1: 0 };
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

/**
 * Some people are in both lists: nearly all, coaches registered as an
 * emergency substitute. One person signs once, as a player if fielded and as
 * staff if not.
 */
function signers({
	players,
	staff,
}: Pick<OpeningContent, "players" | "staff">) {
	const fielded = new Set(
		[...lineupsOf(players).values()].flatMap((lineup) =>
			[...lineup.values()].map(({ id }) => id),
		),
	);
	const coaches = new Set<string>(staff.map(({ id }) => id));
	const playing = players.filter(
		({ id }) => fielded.has(id) || !coaches.has(id),
	);
	const signed = new Set(playing.map(({ id }) => id));
	return { players: playing, staff: staff.filter(({ id }) => !signed.has(id)) };
}

/** The role each staff member holds on the first day, as the career has it. */
function openingRoles(staff: readonly StaffMember[]) {
	const teams = new Set(staff.map(({ team }) => team));
	return new Map(
		[...teams].flatMap((team) => {
			const members = staff.filter((member) => member.team === team);
			const { positions } = aiPositions(members);
			return members.map(
				({ id }) => [id, postOf(positions, id)?.role ?? null] as const,
			);
		}),
	);
}

/**
 * One contract per person, in the order of the content. The payroll of a club
 * is the sum of these, never of the players and the staff on their own.
 */
export function openingContracts(content: OpeningContent): {
	players: PlayerContract[];
	staff: StaffContract[];
} {
	const { season } = content;
	const { players, staff } = signers(content);
	const roles = openingRoles(content.staff);
	const leagues = new Map(content.teams.map(({ id, league }) => [id, league]));
	const leagueOf = (team: string) => {
		const league = leagues.get(team);
		if (league === undefined) throw new RangeError(`${team} has no league`);
		return league;
	};
	const today = `${season}-01-15`;
	const medians = roleMedianAges(content.players, today);
	const playerEnd = endsIn(season, content.ends.players);
	const staffEnd = endsIn(season, content.ends.staff);
	// Once for everyone: building a schema costs more than reading with it.
	const playerSigned = playerContract(season);
	const staffSigned = staffContract(season);
	const terms = (league: string, value: number, end: number | null) => {
		return {
			salary: wageOf(value, league),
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
					awards: NO_AWARDS,
				},
				NEUTRAL_PEAK,
			);
			const offer = terms(league, value, playerEnd(player));
			// The leagues set their minimum for the players only.
			const { minimumSalary } = leagueFinances(league);
			const contract = playerSigned.parse({
				player: player.id,
				...offer,
				salary: max(minimumSalary, offer.salary),
			});
			return withSigningBuyout(contract, season, value);
		}),
		staff: staff.map((member) => {
			const league = leagueOf(member.team);
			const { value } = staffMarketValue({
				member,
				position: roles.get(member.id) ?? null,
				league,
				titles: NO_TITLES,
			});
			const contract = staffSigned.parse({
				staff: member.id,
				...terms(league, value, staffEnd(member)),
			});
			return withSigningBuyout(contract, season, value);
		}),
	};
}
