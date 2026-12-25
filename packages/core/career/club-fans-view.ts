import {
	type BoardObjective,
	type CareerClubFans,
	type ClubFans,
	HONOUR_EVENTS,
	type Money,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import type { SeasonFinances } from "../finance/season-finances";
import { SCALE } from "../math/fixed";
import { abs, idiv, roundHalfEven } from "../math/int";
import type { Career, CareerState } from "./career";
import { sponsorshipOf } from "./finances";
import { type BoardSeason, boardObjectives } from "./objectives";
import { type CareerRows, careerFinals } from "./player-record";
import { prestigeTeams } from "./prestige";
import { type StageFinished, seasonRecord } from "./reputation";
import { knownSquads } from "./squad-popularity";
import { dayOf } from "./waiting";

// The `career.clubFans` query (plan 30, fans and prestige, U1; #2018): the
// fans of a club against its league's and why they moved, with who is behind
// each reason, so no screen works anything out.

type Moved = NonNullable<CareerClubFans["moved"]>;
type Reason = Moved["reasons"][number];
type Trend = Moved["trend"];

/** What a club can move in a year, of the first tariff (`PACE` of its rule). */
const MOST_A_YEAR = 800;
/** Shares of the most a club moves in a year from which a reason counts so much. */
const WEIGHTS = [
	[3, 5000],
	[2, 2000],
	[1, 200],
] as const;
/** The same share, from which the fans grow or fall. */
const NOTABLE = 900;

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);
const total = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0);

interface League {
	readonly season: BoardSeason;
	readonly finances: SeasonFinances;
	readonly tariffs: readonly Money[];
	/** By their seeds. */
	readonly rivals: readonly string[];
}

const fansOf = ({ finances }: Pick<League, "finances">, team: string) =>
	finances.clubs.get(team)?.budget.income.parts.fans ?? 0;

/** Its clubs from the first by their fans. */
function placesOf(league: League) {
	return league.rivals
		.map((team, seed) => ({
			team,
			fans: fansOf(league, team),
			place: league.finances.clubs.get(team)?.budget.fans?.place ?? seed + 1,
		}))
		.sort((a, b) => a.place - b.place);
}

/** What the fans of each club brought in before they moved. */
const beforeOf = (league: League, team: string) =>
	fansOf(league, team) -
	total(
		Object.values(league.finances.clubs.get(team)?.budget.fans?.parts ?? {}),
	);

/** What the sponsors pay more than last season, or less. */
function sponsorsChange(league: League, team: string) {
	const { season, finances, rivals, tariffs } = league;
	const before = beforeOf(league, team);
	const seed = rivals.indexOf(team);
	// In its first season every club has the fans of its seed.
	const opened = rivals.every(
		(id, index) => beforeOf(league, id) === tariffs[index],
	);
	const now = finances.clubs.get(team)?.budget.income.parts.sponsorship ?? 0;
	return (
		now - sponsorshipOf(season, team, seed + 1, opened ? undefined : before)
	);
}

function reasonsOf(
	parts: ClubFans["parts"],
	first: Money,
	ownTitlesOnly: boolean,
): Reason[] {
	const { rivals, titles, ...others } = parts;
	// What the league takes back for the titles it won itself is of its titles.
	const told = ownTitlesOnly
		? { ...others, titles: titles + rivals }
		: { ...others, titles, rivals };
	const cap = idiv(first * MOST_A_YEAR, SCALE);
	return Object.entries(told)
		.filter(([, amount]) => amount)
		.map(([part, amount]) => {
			const key = part as keyof typeof parts;
			const share = idiv(abs(amount) * SCALE, cap);
			const weight =
				key === "balance"
					? 0
					: (WEIGHTS.find(([, least]) => share >= least)?.[0] ?? 0);
			return { key, amount, weight };
		})
		.sort(
			(a, b) =>
				Number(a.key === "balance") - Number(b.key === "balance") ||
				abs(b.amount) - abs(a.amount),
		);
}

/** The stages of a closed season, in their order, as its rule read them. */
const finishedIn = (
	{ formats }: BoardSeason,
	{ placings }: CareerRows,
	closed: number,
): StageFinished[] =>
	formats.flatMap(({ id: competition, stages }) =>
		stages.flatMap(({ id: stage }) => {
			const standings = placings.filter(
				(row) =>
					row.year === closed &&
					row.competition === competition &&
					row.stage === stage,
			);
			return standings.length ? [{ competition, stage, standings }] : [];
		}),
	);

/** What the clubs of the league did in the season that closed. */
function closedYear(
	career: Career,
	{ season, rivals }: League,
	team: string,
	rows: CareerRows | undefined,
) {
	const year = season.year - 1;
	if (!rows)
		return {
			placement: null,
			titles: [],
			lostFinals: [],
			rivals: [],
			squad: [],
		};
	const { graph } = season;
	const finals = careerFinals({ graph, rows })
		.filter((final) => final.year === year)
		.sort(
			(a, b) => HONOUR_EVENTS.indexOf(a.event) - HONOUR_EVENTS.indexOf(b.event),
		);
	const squad = knownSquads(career, rows, year).get(team) ?? [];
	return {
		placement:
			seasonRecord(
				{
					year,
					competitions: season.formats,
					teams: [...graph.teams.values()],
					finished: finishedIn(season, rows, year),
				},
				team,
			)?.placement ?? rivals.length,
		titles: finals
			.filter(({ champion }) => champion === team)
			.map(({ competition }) => competition),
		lostFinals: finals
			.filter(({ second }) => second === team)
			.map(({ competition }) => competition),
		rivals: finals
			.filter(({ champion }) => champion !== team && rivals.includes(champion))
			.map(({ competition, champion }) => ({ competition, team: champion })),
		squad: [...squad].sort((a, b) => b.points - a.points).map(({ id }) => id),
	};
}

const splitTarget = (objectives: readonly BoardObjective[]) =>
	objectives.find((objective) => objective.kind === "placement")?.target;

/** What the board asks of each split in the place of now and in the one before. */
function askedOf({ season, finances }: League, team: string): Moved["asked"] {
	const targetIn = (year: number) =>
		splitTarget(
			boardObjectives(
				{
					competitions: season.formats,
					teams: prestigeTeams({ year, graph: season.graph }, finances),
				},
				team,
			).objectives,
		);
	const now = targetIn(season.year);
	const before = targetIn(season.year - 1);
	return now && before ? { now, before } : null;
}

function movedOf(
	career: Career,
	league: League,
	team: string,
	fans: ClubFans,
	rows: CareerRows | undefined,
): Moved {
	const [first = 0] = league.tariffs;
	const { previousPlace, place, parts } = fans;
	const closed = closedYear(career, league, team, rows);
	const change = total(Object.values(parts));
	const reasons = reasonsOf(
		parts,
		first,
		closed.titles.length > 0 && !closed.rivals.length,
	);
	const counted = reasons.filter(({ weight }) => weight > 0);
	const way = sign(previousPlace - place || change);
	const notable = idiv(idiv(first * MOST_A_YEAR, SCALE) * NOTABLE, SCALE);
	const trend: Trend =
		abs(change) < notable ? "steady" : change > 0 ? "grows" : "falls";
	return {
		previousPlace,
		trend,
		change: { fans: change, sponsorship: sponsorsChange(league, team) },
		reasons,
		main:
			counted.find(({ amount }) => sign(amount) === way) ?? counted[0] ?? null,
		...closed,
		asked: askedOf(league, team),
	};
}

export function clubFansView(
	{ career }: CareerState,
	{ team }: { readonly team: string },
): CareerClubFans | null {
	const season = career?.season.season;
	const own = season?.graph.teams.get(team);
	const budget = career?.finances?.clubs.get(team)?.budget;
	if (!season || !own || !budget || !career.finances) return null;
	const league: League = {
		season,
		finances: career.finances,
		tariffs: leagueFinances(own.competition).bySeed.map(({ fans }) => fans),
		rivals: [...season.graph.teams.values()]
			.filter(({ competition }) => competition === own.competition)
			.sort((a, b) => a.rank - b.rank)
			.map(({ id }) => id),
	};
	const clubs = placesOf(league);
	const all = total(clubs.map(({ fans }) => fans));
	const { fans, sponsorship } = budget.income.parts;
	return {
		season: season.year,
		team,
		preseason: dayOf(career.season) < 0,
		league: own.competition,
		place: clubs.findIndex((club) => club.team === team) + 1,
		share: roundHalfEven(fans * SCALE, all),
		income: fans + sponsorship,
		clubs: clubs.map(({ team, fans }) => ({ team, fans })),
		moved: budget.fans
			? movedOf(career, league, team, budget.fans, career.recordRows?.())
			: null,
	};
}
