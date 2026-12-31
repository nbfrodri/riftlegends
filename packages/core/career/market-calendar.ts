import { daysInYear, stageDays } from "../competition/calendar-windows";
import type { RunningSeason } from "../competition/handlers";
import { leagueFinances } from "../content/league-finances";
import {
	type MarketAction,
	marketPermission,
	type TransferWindow,
	windowsForLeague,
} from "../market/windows";
import { max, min } from "../math/int";
import { internationalsOf } from "./market-internationals";

// The days a career's clubs can trade (plan 17, W1 to W4; #1617). Nothing of
// it is saved: windows come from the season's formats, and who is in an
// international, from its results (`market-internationals`).

/** Days between two rounds of the market while a window is open (W4). */
const ROUND_DAYS = 7;

export type Season = Pick<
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

/** Whether a club cannot sell to `team` on `day` while `team` can buy. */
export function closedTo(season: Season, team: string, day: number) {
	const trades = tradersOn(season, "transfer", day);
	const canBuy = trades(team);
	return (club: string | null) => canBuy && club !== null && !trades(club);
}

/** Whether every club of `teams` can take part in `action` on `day`. */
export const canTrade = (
	season: Season,
	action: MarketAction,
	teams: readonly string[],
	day: number,
) => teams.every(tradersOn(season, action, day));
