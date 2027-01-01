import type {
	StaffContract,
	StaffId,
	StaffMember,
	StaffPost,
} from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import { leagueFinances } from "../content/league-finances";
import { wagesOf } from "../finance/limits";
import {
	decideStaffOffer,
	fairStaffSalary,
	type StaffSituation,
	staffComponents,
} from "../market/staff-decision";
import { staffMarketValue } from "../market/staff-value";
import { withSigningBuyout } from "../market/transfer";
import { max } from "../math/int";
import { postOf, postToTake } from "../staff/positions";
import { ageDate } from "./aging";
import type { Career } from "./career";
import type { StaffNegotiation } from "./market-deals";
import {
	contractsWithout,
	leagueOf,
	type MarketState,
	prospects,
} from "./market-people";
import { teamPositions } from "./staff";

// What the staff's answers read of a career (plan 29, hiring; #1941), as
// `market-people.ts` does for the players.

/** Nothing tells yet which titles each one of the staff won. */
const NO_TITLES = { league: 0, international: 0 };

/** A member of the staff in the season; whoever has no club can be hired. */
export type StaffPerson = Omit<StaffMember, "team"> & {
	readonly team: string | null;
};

export const everyStaff = ({
	season: { content },
}: Pick<MarketState, "season">): readonly StaffPerson[] =>
	content.roster?.staff ?? content.match.staff ?? [];

export const staffIn = (state: MarketState, id: StaffId) =>
	everyStaff(state).find((member) => member.id === id);

export const staffContractOf = ({ career }: MarketState, id: StaffId) =>
	career.contracts.find(
		(contract): contract is StaffContract =>
			"staff" in contract && contract.staff === id,
	);

/** Whoever has a contract in force as a player only plays (#1804). */
export const playsUnderContract = (
	{ career, season }: MarketState,
	id: StaffId,
) =>
	career.contracts.some(
		(contract) =>
			"player" in contract &&
			String(contract.player) === id &&
			contract.untilSeason >= season.year,
	);

/** The club where they are also in the squad, if any. */
export const squadOf = (
	{ season: { content } }: MarketState,
	id: StaffId,
): string | null =>
	(content.roster?.players ?? content.content.players).find(
		(player) => String(player.id) === id,
	)?.team ?? null;

const heldPost = (career: Career, { id, team }: StaffPerson) =>
	team === null ? undefined : postOf(teamPositions(career, team), id);

/** The post of a renewal: the one held or, without one, the one known for. */
export function ownPost(career: Career, member: StaffPerson): StaffPost {
	const held = heldPost(career, member);
	if (held) return held;
	const { knownRole } = member;
	if (knownRole.role === "positionalCoach") return knownRole;
	const { role } = knownRole;
	return role === "analyst" ? { role, slot: 0 } : { role };
}

/**
 * The post of an offer still open as the club's are today: the one held in a
 * renewal and, for who would arrive, the one they would take.
 */
export function offeredPost(career: Career, offer: StaffNegotiation) {
	const { from, staff, post, replaces, signed } = offer;
	if (signed) return post;
	const posts = teamPositions(career, from);
	return postOf(posts, staff) ?? postToTake(posts, post, replaces) ?? post;
}

/** Whoever has no known birth date weighs long contracts as an adult does. */
const UNKNOWN_AGE = 30;

export function staffSituation(
	state: MarketState,
	member: StaffPerson,
	{ from, window }: Pick<StaffNegotiation, "from" | "window">,
): StaffSituation {
	const { career, season } = state;
	const { id, team, birthDate } = member;
	const contract = staffContractOf(state, id);
	const tenure = career.tenures.get(id);
	const since = tenure?.since ?? career.content.season ?? FICTIONAL_YEAR;
	return {
		seed: season.seed,
		season: season.year,
		window,
		member,
		league: leagueOf(state, team ?? from),
		titles: NO_TITLES,
		age: ageOn(birthDate, ageDate(season.year)) ?? UNKNOWN_AGE,
		baseThreshold: 0,
		current:
			team === null || !contract
				? null
				: {
						...prospects(state, member, team),
						salary: contract.salary,
						untilSeason: max(contract.untilSeason, season.year),
						yearsAtClub: max(0, season.year - since),
						post: postOf(teamPositions(career, team), id)?.role ?? null,
						postsHeld: tenure?.posts ?? [],
					},
	};
}

/**
 * Provisional: how far below their usual wage, in points of 5%, the best of
 * clubs can hire them. Without it, a good enough one would pay nothing.
 */
const WAGE_CONCESSION = 5;

/** What `offer` is for them, before what the league allows. */
const clubOf = (
	state: MarketState,
	member: StaffPerson,
	{ from, post, salary, years }: StaffNegotiation,
) => ({ ...prospects(state, member, from), salary, years, post: post.role });

/** What weighs in an offer for them, whatever they answer (#1944). */
export function weighedIn(
	state: MarketState,
	member: StaffPerson,
	offer: StaffNegotiation,
) {
	const situation = staffSituation(state, member, offer);
	return staffComponents(
		situation,
		clubOf(state, member, offer),
		fairStaffSalary(situation, offer.post.role),
	);
}

/** What the person thinks of a legal offer, whatever its round. */
export function weigh(
	state: MarketState,
	member: StaffPerson,
	offer: StaffNegotiation,
) {
	const { from } = offer;
	const situation = staffSituation(state, member, offer);
	const terms = {
		...clubOf(state, member, offer),
		rules: leagueFinances(leagueOf(state, from)),
		payroll: wagesOf(
			contractsWithout(state, from, member.id),
			state.season.year,
		),
	};
	const first = decideStaffOffer(situation, terms);
	if (first.answer === "league-rule") return first;
	const rest = first.components
		.filter(({ factor }) => factor !== "money")
		.reduce((sum, { points }) => sum + points, 0);
	return decideStaffOffer(
		{ ...situation, baseThreshold: max(0, rest - WAGE_CONCESSION) },
		terms,
	);
}

const valueAs = (
	member: StaffPerson,
	position: StaffPost["role"] | null,
	league: string,
) => staffMarketValue({ member, position, league, titles: NO_TITLES }).value;

/** What values them today: the post they hold, if any, and the league. */
export const valuedAs = (state: MarketState, member: StaffPerson) => ({
	position: heldPost(state.career, member)?.role ?? null,
	league: leagueOf(state, member.team ?? state.career.team),
});

/** Their market value today: in their post or, without one, the known role. */
export function staffValue(state: MarketState, member: StaffPerson) {
	const { position, league } = valuedAs(state, member);
	return valueAs(member, position, league);
}

/** What they would be worth in the post and the club of an offer. */
export const staffValueAt = (
	state: MarketState,
	member: StaffPerson,
	{ from, post }: Pick<StaffNegotiation, "from" | "post">,
) => valueAs(member, post.role, leagueOf(state, from));

/** The contract they would sign, with the clause of today's value (F4). */
export function staffContractFor(
	state: MarketState,
	member: StaffPerson,
	offer: Pick<StaffNegotiation, "from" | "post" | "salary" | "years">,
) {
	const { year } = state.season;
	const { salary, years } = offer;
	return withSigningBuyout<StaffContract>(
		{
			staff: member.id,
			salary,
			untilSeason: year + years - 1,
			estimated: [],
		},
		year,
		staffValueAt(state, member, offer),
	);
}
