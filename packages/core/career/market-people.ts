import type {
	MarketTerms,
	PlayerContract,
	Role,
} from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { indexContent } from "../content/content-index";
import { leagueFinances } from "../content/league-finances";
import { wagesOf } from "../finance/limits";
import type {
	PlayerOffer,
	PlayerSituation,
	Prospects,
} from "../market/decision";
import { withSigningBuyout } from "../market/transfer";
import { max, roundHalfEven } from "../math/int";
import type { Career } from "./career";
import { clubObjectives } from "./club-objectives";
import { clubSeasons, countedSeasons } from "./club-years";
import { clubContracts } from "./contracts";
import { everyone, squadsOf } from "./market-squads";
import { ageOf, fairSalary, valueIn } from "./market-value";
import { ambitionOf } from "./objective-rules";
import { homeOf, residencyIn } from "./residency";

// What the market's decisions read of a career (plans 17 and 30; #1617): a
// player's situation, what a club offers him and what the club can pay. They
// are the same whoever manages the club.

/** A career in a season, on the day its market acts. */
export interface MarketState {
	readonly career: Career;
	readonly season: RunningSeason;
	readonly day: number;
	/** An AI club may pass its import slots: it has nobody else to play with. */
	readonly beyondSlots?: boolean;
}

/** Staying as he is scores zero, so that is what an offer has to reach. */
const BASE_THRESHOLD = 0;
/** What it adds once his club refused an offer he wanted (N4). */
const UNSETTLED = 10;

export { everyone };

/** Whether `team` has played a series this season. */
export const hasPlayed = ({ records }: RunningSeason, team: string) =>
	[...records.values()].some(({ teams }) => teams.includes(team));

export function playerIn(
	{ season }: MarketState,
	id: PlayerContract["player"],
) {
	const player = everyone(season).find((other) => other.id === id);
	return player && { ...player, id };
}
export type MarketPlayer = NonNullable<ReturnType<typeof playerIn>>;

export const leagueOf = ({ season }: MarketState, team: string) => {
	const league = season.graph.teams.get(team)?.competition;
	if (league === undefined) throw new RangeError(`${team} plays in no league`);
	return league;
};

export const contractOf = ({ career }: MarketState, id: string) =>
	career.contracts.find(
		(contract): contract is PlayerContract =>
			"player" in contract && contract.player === id,
	);

export const isUsers = ({ team, sacked }: Career, club: string | null) =>
	!sacked && team === club;

/** A club the season does not play has no league to value its people by. */
export const playsIn = (
	{ season }: MarketState,
	{ team }: { readonly team: string | null },
) => team === null || season.graph.teams.has(team);

/**
 * The league whose money values him: his club's or, for a free agent, his
 * home's, whoever offers. Without either, the one of `buyer`.
 */
export const leagueValuing = (
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
) =>
	player.team
		? leagueOf(state, player.team)
		: (homeOf(state, player.id)?.competition ?? leagueOf(state, buyer));

/** Who plays for `team`, one per role. */
export const startersOf = ({ season }: MarketState, team: string) => [
	...(indexContent(season.content.content).rosters.get(team)?.values() ?? []),
];

/**
 * How many of the five starters of `team` take an import slot (D6), leaving out
 * whoever plays `replaced`.
 */
export const importsIn = (state: MarketState, team: string, replaced?: Role) =>
	startersOf(state, team).filter(
		({ id, role }) =>
			role !== replaced &&
			residencyIn(state, id, leagueOf(state, team)) === "import",
	).length;

/** What `team` is like, whoever joins it. */
export function prospects(
	state: MarketState,
	person: { readonly id: string; readonly team: string | null },
	team: string,
): Prospects {
	const { season } = state;
	const { teams } = season.graph;
	const { objectives, leagueRank, leagueSize } = clubObjectives(
		season,
		state.career,
	)(team);
	const league = leagueOf(state, team);
	const format = season.formats.find(({ id }) => id === league);
	if (!format) throw new RangeError(`${team} plays in no league`);
	const lineup = startersOf(state, team);
	const region = teams.get(team)?.region;
	const home = homeOf(state, person.id)?.region;
	const now = person.team === null ? undefined : teams.get(person.team)?.region;
	return {
		team,
		teamLevel: roundHalfEven(
			lineup.reduce((sum, { level }) => sum + level, 0),
			max(1, lineup.length),
		),
		...ambitionOf(
			{ league: format, place: leagueRank, size: leagueSize },
			objectives,
		),
		sameRegion: region === home,
		// A club works in its region's language: his, or the one he works in now.
		speaksLanguage: region === home || region === now,
	};
}

/** The best other player of his position in `team`; the first, if equal. */
export const rivalIn = (
	state: MarketState,
	player: MarketPlayer,
	team: string,
) =>
	squadsOf(state)
		.matesOf({ ...player, team })
		.reduce<MarketPlayer | undefined>(
			(best, next) => (!best || next.level > best.level ? next : best),
			undefined,
		);

/** What `player` would find in `team`, or finds there now. */
export function clubFor(
	state: MarketState,
	player: MarketPlayer,
	team: string,
) {
	return {
		...prospects(state, player, team),
		rivalLevel: rivalIn(state, player, team)?.level ?? null,
		residency: residencyIn(state, player.id, leagueOf(state, team)),
	};
}

/** How `player` weighs the offers of `buyer` in one of its `window`s. */
export function situationOf(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	window: number,
	estimatedSalary?: number,
): PlayerSituation {
	const { career, season } = state;
	const { market } = career;
	const contract = contractOf(state, player.id);
	// A free agent compares every offer with the same salary: his home's.
	const league = leagueValuing(state, player, buyer);
	const unsettled =
		player.team === buyer && market.unsettled.includes(player.id);
	return {
		seed: season.seed,
		season: season.year,
		window,
		player: player.id,
		age: ageOf(state, player),
		level: player.level,
		personality: player.personality,
		baseThreshold: BASE_THRESHOLD + (unsettled ? UNSETTLED : 0),
		fairSalary:
			estimatedSalary ?? fairSalary(valueIn(state, player, league), league),
		current:
			player.team === null || !contract
				? null
				: {
						...clubFor(state, player, player.team),
						salary: contract.salary,
						// Whoever plays on without one could leave this season.
						untilSeason: max(contract.untilSeason, season.year),
						yearsAtClub: countedSeasons(clubSeasons(state, player)),
						requestsMet: market.treatment[player.id] ?? 0,
					},
	};
}

/** The contracts in force of `team`, but for the one of `person`. */
export const contractsWithout = (
	{ career, season }: MarketState,
	team: string,
	person: string,
) =>
	clubContracts(career, team).filter(
		(contract) =>
			contract.untilSeason >= season.year &&
			("player" in contract ? contract.player : contract.staff) !== person,
	);

/** What `buyer` offers him. Its payroll and roster leave him out. */
export function offerFrom(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	{ id, salary, years }: Pick<MarketTerms, "salary" | "years"> & { id: string },
): PlayerOffer {
	const { season } = state;
	const others = contractsWithout(state, buyer, player.id);
	return {
		...clubFor(state, player, buyer),
		id,
		salary,
		years,
		rules: leagueFinances(leagueOf(state, buyer)),
		payroll: wagesOf(others, season.year),
		rosterSize: others.filter((contract) => "player" in contract).length,
	};
}

/** The contract he would sign, with the clause of his `value` today. */
export function contractFor(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	{ salary, years }: Pick<MarketTerms, "salary" | "years">,
	value = valueIn(state, player, leagueOf(state, buyer)),
) {
	const { year } = state.season;
	return withSigningBuyout<PlayerContract>(
		{
			player: player.id,
			salary,
			untilSeason: year + years - 1,
			estimated: [],
		},
		year,
		value,
	);
}

/** What names the only negotiation of a club and a person in a window. */
export const offerIdOf = (
	year: number,
	window: number,
	from: string,
	person: string,
) => `market-${year}-${window}-${from}-${person}`;
