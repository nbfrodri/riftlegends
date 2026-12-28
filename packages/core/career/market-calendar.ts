import { daysInYear, stageDays } from "../competition/calendar-windows";
import type { RunningSeason } from "../competition/handlers";
import { enteringPlaces, eventPlaces } from "../competition/region-seats";
import type { StageProgress } from "../competition/season-stages";
import {
	type StageNode,
	sourcesOf,
	stageKey,
} from "../competition/stage-model";
import { leagueFinances } from "../content/league-finances";
import {
	type MarketAction,
	marketPermission,
	type TransferWindow,
	windowsForLeague,
} from "../market/windows";
import { max, min } from "../math/int";

// The days a career's clubs can trade (plan 17, W1 to W4; #1617). Nothing of
// it is saved: windows come from the season's formats, and who is in an
// international, from its results.

/** Days between two rounds of the market while a window is open (W4). */
const ROUND_DAYS = 7;

type Season = Pick<
	RunningSeason,
	| "year"
	| "formats"
	| "graph"
	| "stages"
	| "outcomes"
	| "calendar"
	| "qualifications"
>;

/** The last day of the same formats a year before (W1). */
const previousFinal = ({ formats, year }: Season) =>
	formats
		.flatMap(({ stages }) =>
			stages.map((stage) => stageDays(stage.window, year - 1).endDay - 1),
		)
		.reduce(max, 0);

const known = new WeakMap<
	Season["formats"],
	Map<number, readonly TransferWindow[]>
>();

/** Every window of the season, of all its leagues; read once per season. */
export function seasonWindows(season: Season): readonly TransferWindow[] {
	const byYear = known.get(season.formats) ?? new Map();
	known.set(season.formats, byYear);
	const windows = byYear.get(season.year) ?? windowsIn(season);
	byYear.set(season.year, windows);
	return windows;
}

function windowsIn(season: Season): readonly TransferWindow[] {
	const previousFinalDay = previousFinal(season);
	return season.formats
		.filter(({ kind }) => kind === "league")
		.flatMap((league) =>
			windowsForLeague({
				year: season.year,
				previousFinalDay,
				league,
				rosterLockDays: leagueFinances(league.id).rosterLockDays,
			}),
		);
}

/** Those of `windows` in the league `club` plays in; none without a club. */
export const windowsOf = (
	windows: readonly TransferWindow[],
	{ graph }: Pick<Season, "graph">,
	club: string | null,
) =>
	windows.filter(
		({ league }) =>
			club !== null && graph.teams.get(club)?.competition === league,
	);

/**
 * The first day after `day` a window of `league` opens. After the last of the
 * season it is the next offseason's, in days of this season.
 */
export function nextOpening(season: Season, league: string, day: number) {
	const own = (windows: readonly TransferWindow[]) =>
		windows.filter((window) => window.league === league);
	const next = own(seasonWindows(season)).find(({ openDay }) => openDay > day);
	if (next) return next.openDay;
	const [offseason] = own(seasonWindows({ ...season, year: season.year + 1 }));
	return offseason ? offseason.openDay + daysInYear(season.year) : null;
}

/** Whether the window of `league` is open on `day`, whoever is locked. */
export const isWindowOpen = (season: Season, league: string, day: number) =>
	seasonWindows(season).some(
		(window) =>
			window.league === league &&
			window.openDay <= day &&
			day <= window.closeDay,
	);

/** The index of the last of a league's `windows` to open by `day` (P4). */
export const lastWindow = (windows: readonly TransferWindow[], day: number) =>
	max(0, windows.filter(({ openDay }) => openDay <= day).length - 1);

/** Whether the market of `window` moves on `day`. */
export const isMarketDay = (
	{ openDay, closeDay }: TransferWindow,
	day: number,
) =>
	day === closeDay ||
	(openDay <= day && day < closeDay && (day - openDay) % ROUND_DAYS === 0);

/** The market days from `from` up to, and without, `until`, in order. */
export function marketDays(
	windows: readonly TransferWindow[],
	from: number,
	until: number,
) {
	const days = new Set<number>();
	for (const window of windows) {
		const last = min(window.closeDay, until - 1);
		for (let day = max(from, window.openDay); day <= last; day++)
			if (isMarketDay(window, day)) days.add(day);
	}
	return [...days].sort((a, b) => a - b);
}

/** Whether a team of an unfinished `stage` still plays in it or goes on. */
function staysIn({ stage }: StageNode, progress: StageProgress, team: string) {
	const series = progress.played.filter(({ fixture }) =>
		fixture.teams.includes(team),
	);
	const { play } = stage;
	if (play.type === "swiss")
		return series.filter(({ winner }) => winner !== team).length < play.losses;
	if (!progress.bracket) return true;
	const awaits = progress.bracket.matches.some(
		({ status, teamA, teamB }) =>
			(status === "ready" || status === "waiting") &&
			(teamA === team || teamB === team),
	);
	// Out of the bracket after a win, it goes on to the next stage.
	return awaits || series.at(-1)?.winner === team;
}

/** Whether `team` is out of the competition of `nodes`, its stages in order. */
function isOut(
	season: Season,
	nodes: readonly StageNode[],
	team: string,
): boolean {
	const progressOf = ({ ref }: StageNode) => season.stages.get(stageKey(ref));
	const own = nodes
		.filter((node) =>
			progressOf(node)?.standings.rows.some((row) => row.team === team),
		)
		.at(-1);
	const progress = own && progressOf(own);
	// Qualified for a stage that has not drawn its teams yet.
	if (!own || !progress) return nodes.every((node) => progressOf(node));
	if (!progress.done) return !staysIn(own, progress, team);
	const awaitsNext = nodes
		.slice(nodes.indexOf(own) + 1)
		.some((node) => !progressOf(node));
	return !awaitsNext || !staysIn(own, progress, team);
}

/**
 * The first day of the stage that takes `place` of `league`: the first of the
 * event while a result still decides who takes each one.
 */
function entryDay(
	season: Season,
	nodes: readonly StageNode[],
	league: string,
	place: number,
) {
	const entry = nodes.find((node) =>
		sourcesOf(node.stage).some((source) => {
			if (source.kind !== "qualified" && source.kind !== "pots") return false;
			const taken = enteringPlaces(season.graph, node, source, season.outcomes);
			return (
				"pending" in taken ||
				taken.places.some((own) => own.league === league && own.place === place)
			);
		}),
	);
	return entry && stageDays(entry.stage.window, season.year).startDay;
}

/** The days `team` plays in `nodes`, as far as the season knows them. */
function firstKnownDay(
	season: Season,
	nodes: readonly StageNode[],
	team: string,
) {
	const days = nodes.flatMap(({ ref }) => {
		const progress = season.stages.get(stageKey(ref));
		const entry = season.calendar.find(
			(stage) => stageKey(stage.ref) === stageKey(ref),
		);
		const own = new Set(
			[
				...(progress?.played.map(({ fixture }) => fixture) ?? []),
				...(progress?.fixtures ?? []),
			]
				.filter(({ teams }) => teams.includes(team))
				.map(({ id }) => JSON.stringify([ref.competition, ref.stage, id])),
		);
		return (
			entry?.series.filter(({ id }) => own.has(id)).map((s) => s.day) ?? []
		);
	});
	return days.length ? days.reduce(min) : undefined;
}

/** The teams qualified for the internationals of the season (W3). */
export function internationalsOf(season: Season) {
	return season.formats
		.filter(({ kind }) => kind === "international")
		.flatMap(({ id: competition }) => {
			const nodes = [...season.graph.nodes.values()].filter(
				({ ref }) => ref.competition === competition,
			);
			const { places } = eventPlaces(
				season.graph,
				competition,
				season.outcomes,
			);
			return places.flatMap(({ league, place }) => {
				const key = JSON.stringify([competition, league, place]);
				const team = season.qualifications.get(key)?.team;
				if (typeof team !== "string") return [];
				const firstSeriesDay =
					firstKnownDay(season, nodes, team) ??
					entryDay(season, nodes, league, place);
				return firstSeriesDay === undefined
					? []
					: [
							{
								competition,
								team,
								firstSeriesDay,
								eliminated: isOut(season, nodes, team),
							},
						];
			});
		});
}

/** Whether each club can take part in `action` on `day` (W2, W3). */
export function tradersOn(
	season: Season,
	action: MarketAction,
	day: number,
): (team: string) => boolean {
	const windows = seasonWindows(season);
	const internationals = internationalsOf(season);
	return (team) => {
		const league = season.graph.teams.get(team)?.competition;
		return (
			league !== undefined &&
			marketPermission(action, {
				team,
				day,
				rules: leagueFinances(league),
				windows,
				internationals,
			}).ok
		);
	};
}

/** Whether every club of `teams` can take part in `action` on `day`. */
export const canTrade = (
	season: Season,
	action: MarketAction,
	teams: readonly string[],
	day: number,
) => teams.every(tradersOn(season, action, day));
