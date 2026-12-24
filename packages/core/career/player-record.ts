import {
	AWARD_KINDS,
	type AwardKind,
	type HonourCompetition,
	type PastHonours,
	type PastResult,
	type PlayerPast,
	type RealHonours,
} from "@rift-legends/contracts";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import type { StageGraph } from "../competition/stage-model";
import { max } from "../math/int";
import type { HonourEvent, PlayerRecord } from "../players/popularity";
import { type AwardRows, yearAwards } from "./awards";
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
function tournamentOf({ event, name }: HonourCompetition): string {
	if (event === "firstStand") return "first-stand";
	if (event !== "league") return event;
	const league = name.replace(/ \d{4}\b.*$/, "");
	return RENAMED[league] ?? league;
}

const ALL_PRO = ["allPro1", "allPro2", "allPro3"] as const;

/** The projection rows of every competition the player played (#731). */
export type CareerRows = AwardRows;

interface RecordSource {
	/** Of the career's content copy; absent in one saved before them (R3). */
	readonly honours: RealHonours | undefined;
	/** The year the career started in: it is played, so nothing real of it counts. */
	readonly firstSeason: number;
	readonly graph: StageGraph;
	readonly rows: CareerRows;
	/** The levels known of the player: when the career started and now. */
	readonly levels: readonly number[];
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

/** What a player won in the career's finished competitions (F4). */
function careerPast(
	player: string,
	{ graph, rows }: Pick<RecordSource, "graph" | "rows">,
): PastHonours {
	const eventOf = (competition: string) => honourEvent(graph, competition);
	const games = rows.rosters.filter(
		(row) => row.player === player && row.games > 0,
	);
	const titles: PastResult[] = [];
	const lostFinals: PastResult[] = [];
	for (const { year, competition, team: champion, mvp } of rows.honours) {
		const event = eventOf(competition);
		if (!event) continue;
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
		if (teams.has(champion)) {
			titles.push(result(champion));
			continue;
		}
		// Without an MVP of the final there was none: a table decided it.
		if (!mvp) continue;
		const [, second] = finalPlacings(graph, rows.placings, year, competition);
		if (second && teams.has(second.team)) lostFinals.push(result(second.team));
	}
	const years = [...new Set(games.map(({ year }) => year))].sort(
		(a, b) => a - b,
	);
	return {
		titles,
		lostFinals,
		awards: years.flatMap((year) =>
			awardsOf(player, yearAwards(graph, rows, year)).flatMap(
				({ competition, award }) => {
					const event = eventOf(competition);
					return event ? [{ year, event, competition, award }] : [];
				},
			),
		),
		starterYears: years.filter(
			(year) =>
				games
					.filter((row) => row.year === year)
					.filter(({ competition }) => graph.leagues.has(competition))
					.reduce((sum, row) => sum + row.games, 0) >= STARTER_GAMES,
		),
	};
}

/** The MVP of an international is no award of its own: only its final's is. */
function awardsOf(
	player: string,
	{ competitions, leagues }: ReturnType<typeof yearAwards>,
) {
	const isLeague = new Set(leagues.map(({ league }) => league));
	const given: { competition: string; award: AwardKind }[] = [];
	for (const { competition, mvp, finalMvp } of competitions) {
		if (isLeague.has(competition) && mvp?.player === player)
			given.push({ competition, award: "leagueMvp" });
		if (finalMvp?.player === player)
			given.push({ competition, award: "finalsMvp" });
	}
	for (const { league, teams } of leagues)
		for (const [index, award] of ALL_PRO.entries())
			if (teams[index]?.some((line) => line.player === player))
				given.push({ competition: league, award });
	return given;
}

/** What `careerRecord` gives, from its sources one by one. */
export function playerRecord(
	player: string,
	{ honours, firstSeason, graph, rows, levels }: RecordSource,
): PlayerPast & { readonly record: PlayerRecord } {
	const real = honours ? realPast(honours, player, firstSeason) : null;
	const career = careerPast(player, { graph, rows });
	const all = real ? [real, career] : [career];
	const awards = all.flatMap((past) => past.awards);
	const count = (kind: AwardKind) =>
		awards.filter(({ award }) => award === kind).length;
	return {
		real,
		career,
		record: {
			titles: all.flatMap(({ titles }) => titles),
			lostFinals: all.flatMap(({ lostFinals }) => lostFinals),
			awards: Object.fromEntries(
				AWARD_KINDS.map((kind) => [kind, count(kind)]),
			) as Record<AwardKind, number>,
			starterYears: all.flatMap(({ starterYears }) => starterYears).length,
			peakLevel: levels.reduce((best, level) => max(best, level), 0),
		},
	};
}

/**
 * Everything of a player's career, for their card, popularity and retirement;
 * `null` before the first season. No level is kept between the one the career
 * started with and the present one, so the highest of the two is their peak.
 */
export function careerRecord(career: Career, player: string, rows: CareerRows) {
	const { season } = career.season;
	if (!season) return null;
	const levels = [career.content, season.content].flatMap(({ content }) =>
		content.players.filter(({ id }) => id === player).map(({ level }) => level),
	);
	return playerRecord(player, {
		honours: career.content.honours,
		firstSeason: career.content.season ?? FICTIONAL_YEAR,
		graph: season.graph,
		rows,
		levels,
	});
}
