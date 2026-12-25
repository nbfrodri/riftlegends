import type {
	HonourCompetition,
	PastHonours,
	PastResult,
	PlayerPast,
	RealHonours,
} from "@rift-legends/contracts";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import type { StageGraph } from "../competition/stage-model";
import { max } from "../math/int";
import {
	type HonourEvent,
	type PlayerRecord,
	recordOf,
} from "../players/popularity";
import type { KnownPlayer } from "../players/popularity-course";
import { type AwardRows, groupBy, yearAwards } from "./awards";
import type { Career } from "./career";
import { finalPlacings } from "./history";

// What a player has won before the career and in it (plan 27, R1 to R3), and
// the record his popularity is worked out of (plan 16, F3 and F4; #1721).

/** Games in main leagues that make a year one as a starter (plan 16, §5). */
const STARTER_GAMES = 20;

const INTERNATIONALS: Readonly<Record<string, HonourEvent>> = {
	worlds: "worlds",
	msi: "msi",
	"first-stand": "firstStand",
};
/** What a competition of the career counts as; `undefined`, nothing. */
export const honourEvent = (
	{ leagues }: Pick<StageGraph, "leagues">,
	competition: string,
): HonourEvent | undefined =>
	leagues.has(competition) ? "league" : INTERNATIONALS[competition];

/** Leagues that go on today under another name. */
const RENAMED: Readonly<Record<string, string>> = {
	Champions: "LCK",
	"EU LCS": "LEC",
	"NA LCS": "LCS",
	"LTA North": "LCS",
	"LTA South": "CBLOL",
};
/** «LCK», of «LCK 2015 Spring» or of the «Champions 2014 Winter» it was. */
export function tournamentOf({
	event,
	name,
}: Pick<HonourCompetition, "event" | "name">): string {
	if (event === "firstStand") return "first-stand";
	if (event !== "league") return event;
	const league = name.replace(/ \d{4}\b.*$/, "");
	return RENAMED[league] ?? league;
}

const ALL_PRO = ["allPro1", "allPro2", "allPro3"] as const;

/** The projection rows of every competition the players asked about played (#731). */
export type CareerRows = AwardRows;

interface RecordSource {
	/** Of the career's content copy; absent in one saved before them (R3). */
	readonly honours: RealHonours | undefined;
	/** The year the career started in: it is played, so nothing real of it counts. */
	readonly firstSeason: number;
	readonly graph: StageGraph;
	readonly rows: CareerRows;
}

/**
 * What a real player won before the career's first season; empty for anyone
 * else (R1). The content also has the season it was made in (D4).
 */
function realPast(
	{ competitions, players }: RealHonours,
	player: string,
	firstSeason: number,
): PastHonours {
	const own = players.find((row) => row.player === player);
	const of = (index: number) => {
		const found = competitions[index];
		if (!found) throw new Error(`No competition ${index} in the honours`);
		return found;
	};
	const isBefore = ({ year }: HonourCompetition) => year < firstSeason;
	const heading = ({ year, event, name }: HonourCompetition) => ({
		year,
		event,
		competition: name,
	});
	const results = (
		indexes: readonly number[] = [],
		finalist: "champion" | "runnerUp",
	) =>
		indexes
			.map(of)
			.filter(isBefore)
			.map((competition): PastResult => {
				const { name: team = "", id: club = "" } = competition[finalist] ?? {};
				return {
					...heading(competition),
					tournament: tournamentOf(competition),
					team,
					club,
				};
			});
	return {
		titles: results(own?.titles, "champion"),
		lostFinals: results(own?.lostFinals, "runnerUp"),
		awards: (own?.awards ?? [])
			.map(([index, award]) => ({ competition: of(index), award }))
			.filter(({ competition }) => isBefore(competition))
			.map(({ competition, award }) => ({ ...heading(competition), award })),
		starterYears: (own?.starterYears ?? []).filter(
			(year) => year < firstSeason,
		),
	};
}

interface Final {
	readonly year: number;
	readonly competition: string;
	readonly event: HonourEvent;
	readonly champion: string;
	/** Who lost the final; without an MVP of it a table decided: nobody did. */
	readonly second: string | undefined;
}
type GivenAward = PastHonours["awards"][number];

/** Who won each competition that finished, and who lost its final. */
export const careerFinals = ({
	graph,
	rows,
}: Pick<RecordSource, "graph" | "rows">): Final[] =>
	rows.honours.flatMap((row) => {
		const { year, competition, team: champion, mvp } = row;
		const event = honourEvent(graph, competition);
		if (!event) return [];
		const [, second] = mvp
			? finalPlacings(graph, rows.placings, year, competition)
			: [];
		return [{ year, competition, event, champion, second: second?.team }];
	});

/** What the rows tell of everyone, worked out once however many are asked. */
function careerIndex({ graph, rows }: Pick<RecordSource, "graph" | "rows">) {
	const finals = careerFinals({ graph, rows });
	const years = [...new Set(finals.map(({ year }) => year))].sort(
		(a, b) => a - b,
	);
	const awards = years.flatMap((year) =>
		awardsOf(yearAwards(graph, rows, year)).flatMap(
			({ player, competition, award }) => {
				const event = honourEvent(graph, competition);
				const given = event && { year, event, competition, award };
				return given ? [{ player, given }] : [];
			},
		),
	);
	return {
		graph,
		finals,
		awards: groupBy(awards, ({ player }) => player),
		games: groupBy(
			rows.rosters.filter(({ games }) => games > 0),
			({ player }) => player,
		),
	};
}

/** What a player won in the career's finished competitions (F4). */
function careerPast(
	player: string,
	index: ReturnType<typeof careerIndex>,
): PastHonours {
	const games = index.games.get(player) ?? [];
	const titles: PastResult[] = [];
	const lostFinals: PastResult[] = [];
	for (const { year, competition, event, champion, second } of index.finals) {
		const teams = new Set(
			games
				.filter((row) => row.year === year && row.competition === competition)
				.map(({ team }) => team),
		);
		const result = (team: string) => ({
			year,
			event,
			tournament: competition,
			competition,
			team,
			club: team,
		});
		if (teams.has(champion)) titles.push(result(champion));
		else if (second !== undefined && teams.has(second))
			lostFinals.push(result(second));
	}
	const years = [...new Set(games.map(({ year }) => year))].sort(
		(a, b) => a - b,
	);
	return {
		titles,
		lostFinals,
		awards: (index.awards.get(player) ?? []).map(({ given }) => given),
		starterYears: years.filter(
			(year) =>
				games
					.filter((row) => row.year === year)
					.filter(({ competition }) => index.graph.leagues.has(competition))
					.reduce((sum, row) => sum + row.games, 0) >= STARTER_GAMES,
		),
	};
}

/** The MVP of an international is no award of its own: only its final's is. */
function awardsOf({ competitions, leagues }: ReturnType<typeof yearAwards>) {
	const isLeague = new Set(leagues.map(({ league }) => league));
	const given: (Pick<GivenAward, "competition" | "award"> & {
		readonly player: string;
	})[] = [];
	for (const { competition, mvp, finalMvp } of competitions) {
		if (isLeague.has(competition) && mvp)
			given.push({ player: mvp.player, competition, award: "leagueMvp" });
		if (finalMvp)
			given.push({ player: finalMvp.player, competition, award: "finalsMvp" });
	}
	for (const { league, teams } of leagues)
		for (const [index, award] of ALL_PRO.entries())
			for (const { player } of teams[index] ?? [])
				given.push({ player, competition: league, award });
	return given;
}

/** What `careerRecords` gives, from its sources one by one. */
export function playerRecords({
	honours,
	firstSeason,
	...career
}: RecordSource) {
	const index = careerIndex(career);
	/** `levels` are those known of the player: when the career started and now. */
	return (
		player: string,
		levels: readonly number[],
	): PlayerPast & {
		readonly won: KnownPlayer["won"];
		readonly record: PlayerRecord;
	} => {
		const real = honours ? realPast(honours, player, firstSeason) : null;
		const career = careerPast(player, index);
		const all = real ? [real, career] : [career];
		const won = {
			titles: all.flatMap(({ titles }) => titles),
			lostFinals: all.flatMap(({ lostFinals }) => lostFinals),
			awards: all.flatMap(({ awards }) => awards),
			starterYears: all.flatMap(({ starterYears }) => starterYears),
		};
		const peakLevel = levels.reduce((best, level) => max(best, level), 0);
		return { real, career, won, record: recordOf(won, peakLevel) };
	};
}

/**
 * Everything of the career of whichever player is asked about, for their card,
 * popularity and retirement; `null` before the first season. `rows` are those
 * of the competitions they played. No level is kept between the one the career
 * started with and the present one, so the highest of the two is their peak.
 */
export function careerRecords(career: Career, rows: CareerRows) {
	const { season } = career.season;
	if (!season) return null;
	const firstSeason = career.content.season ?? FICTIONAL_YEAR;
	const of = playerRecords({
		honours: career.content.honours,
		firstSeason,
		graph: season.graph,
		rows,
	});
	const levelsOf = ({ content }: Career["content"] | typeof season.content) =>
		new Map(content.players.map(({ id, level }) => [id, level]));
	const opening = levelsOf(career.content);
	const present = levelsOf(season.content);
	return (player: string) => {
		const openingLevel = opening.get(player) ?? 0;
		const level = present.get(player) ?? 0;
		return {
			...of(player, [openingLevel, level]),
			openingLevel,
			level,
			firstSeason,
			season: season.year,
		};
	};
}

/** `careerRecords` of one player. */
export const careerRecord = (
	career: Career,
	player: string,
	rows: CareerRows,
) => careerRecords(career, rows)?.(player) ?? null;
