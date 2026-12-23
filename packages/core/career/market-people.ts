import type {
	MarketNegotiation,
	MarketTerms,
	PlayerContract,
	StaffContract,
} from "@rift-legends/contracts";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import type { RunningSeason } from "../competition/handlers";
import { indexContent } from "../content/content-index";
import { leagueFinances } from "../content/league-finances";
import {
	type ClubFinances,
	type MarketOffer,
	wagesOf,
} from "../finance/limits";
import { boardLimits } from "../finance/season-finances";
import type {
	PlayerOffer,
	PlayerSituation,
	Prospects,
} from "../market/decision";
import { wageOf } from "../market/factors";
import { withSigningBuyout } from "../market/transfer";
import { playerValueAtPeak } from "../market/value";
import { max, roundHalfEven } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";
import type { Career } from "./career";
import { clubContracts } from "./contracts";
import { boardObjectives } from "./objectives";

// What the market's decisions read of a career (plans 17 and 30; #1617): a
// player's situation, what a club offers him and what the club can pay. They
// are the same whoever manages the club.

/** A career in a season, on the day its market acts. */
export interface MarketState {
	readonly career: Career;
	readonly season: RunningSeason;
	readonly day: number;
}

/** Staying as he is scores zero, so that is what an offer has to reach. */
const BASE_THRESHOLD = 0;
/** What it adds once his club refused an offer he wanted (N4). */
const UNSETTLED = 10;
/** The career has no titles nor form of its players in its state. */
const NO_TITLES = { league: 0, international: 0 };
/** The own peak is hidden: a club that names its price must not reveal it. */
const NEUTRAL_PEAK = 0;

const everyone = ({ content }: RunningSeason) =>
	content.roster?.players ?? content.content.players;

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

function ageOf({ career, season }: MarketState, player: MarketPlayer) {
	const today = `${season.year}-01-15`;
	const medians = roleMedianAges(career.content.content.players, today);
	return developmentAge(player, today, medians).age;
}

/** His market value in `league`, in whole dollars. */
export function valueIn(
	state: MarketState,
	player: MarketPlayer,
	league: string,
) {
	const attributes = state.season.content.match.players.find(
		({ id }) => id === player.id,
	)?.attributes;
	if (!attributes) throw new RangeError(`${player.id} has no attributes`);
	return playerValueAtPeak(
		{
			id: player.id,
			role: player.role,
			level: player.level,
			attributes,
			remainders: {},
			age: ageOf(state, player),
			league,
			form: null,
			titles: NO_TITLES,
		},
		NEUTRAL_PEAK,
	).value;
}

/** The region where he started the career, which is his home. */
function homeOf({ career, season }: MarketState, id: string) {
	const start = career.content.content.players.find(
		(player) => player.id === id,
	);
	return start && season.graph.teams.get(start.team);
}

/** What `team` is like, whoever joins it. */
function prospects(
	state: MarketState,
	player: MarketPlayer,
	team: string,
): Prospects {
	const { season } = state;
	const { teams } = season.graph;
	const { objectives } = boardObjectives(
		{ competitions: season.formats, teams: [...teams.values()] },
		team,
	);
	const lineup = [
		...(indexContent(season.content.content).rosters.get(team)?.values() ?? []),
	];
	const region = teams.get(team)?.region;
	const home = homeOf(state, player.id)?.region;
	const now = player.team === null ? undefined : teams.get(player.team)?.region;
	return {
		team,
		teamLevel: roundHalfEven(
			lineup.reduce((sum, { level }) => sum + level, 0),
			max(1, lineup.length),
		),
		// What its board asks for says what it plays for.
		titleContender: objectives.some(
			(goal) => goal.kind === "placement" && goal.target === "final",
		),
		internationalContender: objectives.some(({ kind }) => kind === "qualify"),
		sameRegion: region === home,
		// A club works in its region's language: his, or the one he works in now.
		speaksLanguage: region === home || region === now,
	};
}

/** What `player` would find in `team`, or finds there now. */
function clubFor(state: MarketState, player: MarketPlayer, team: string) {
	const league = leagueOf(state, team);
	const home = homeOf(state, player.id)?.competition;
	const rivals = everyone(state.season).filter(
		(other) =>
			other.team === team &&
			other.role === player.role &&
			other.id !== player.id,
	);
	const residency =
		home === league
			? ("local" as const)
			: home &&
					leagueFinances(league).residentFrom.some((from) => from === home)
				? ("resident" as const)
				: ("import" as const);
	return {
		...prospects(state, player, team),
		rivalLevel: rivals.length
			? rivals.map(({ level }) => level).reduce(max)
			: null,
		residency,
	};
}

/** How `player` weighs the offers of `buyer` in one of its `window`s. */
export function situationOf(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	window: number,
): PlayerSituation {
	const { career, season } = state;
	const { market, content } = career;
	const contract = contractOf(state, player.id);
	const league = leagueOf(state, player.team ?? buyer);
	const unsettled =
		player.team === buyer && market.unsettled.includes(player.id);
	const joined = market.joined[player.id] ?? content.season ?? FICTIONAL_YEAR;
	return {
		seed: season.seed,
		season: season.year,
		window,
		player: player.id,
		age: ageOf(state, player),
		level: player.level,
		personality: player.personality,
		baseThreshold: BASE_THRESHOLD + (unsettled ? UNSETTLED : 0),
		fairSalary: max(
			leagueFinances(league).minimumSalary,
			wageOf(valueIn(state, player, league), league),
		),
		current:
			player.team === null || !contract
				? null
				: {
						...clubFor(state, player, player.team),
						salary: contract.salary,
						// Whoever plays on without one could leave this season.
						untilSeason: max(contract.untilSeason, season.year),
						yearsAtClub: max(0, season.year - joined),
						// The requests are #1618's.
						requestsMet: 0,
					},
	};
}

/** What `buyer` offers him. Its payroll and roster leave him out. */
export function offerFrom(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	{ id, salary, years }: Pick<MarketTerms, "salary" | "years"> & { id: string },
): PlayerOffer {
	const { season, career } = state;
	const others = clubContracts(career, buyer).filter(
		(contract) =>
			contract.untilSeason >= season.year &&
			!("player" in contract && contract.player === player.id),
	);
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

/** The contract he would sign, with the clause of today's value. */
export function contractFor(
	state: MarketState,
	player: MarketPlayer,
	buyer: string,
	{ salary, years }: Pick<MarketTerms, "salary" | "years">,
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
		valueIn(state, player, leagueOf(state, buyer)),
	);
}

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
	{ career, season }: MarketState,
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
