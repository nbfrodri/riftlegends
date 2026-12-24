import {
	MIN_GAMES,
	type PlayerStatLine,
	type Role,
} from "@rift-legends/contracts";
import type { StatSeason } from "../stat-text";
import {
	failedQuery,
	type StatsSource,
	useSeasonStats,
	useStatSeasons,
} from "../stats-queries";

// The stats of the player card (plan 42, E7): his lines and those of whoever
// he is compared with, in the chosen season. In a career it opens on the
// season in play once he has the minimum of games, and on last season before.

/** What the user has chosen to see, or the leaders he came from. */
export interface StatChoice {
	readonly season?: StatSeason | undefined;
	/** The one with the most games without it. */
	readonly line?: { readonly league: string; readonly role: Role } | undefined;
}

/** Of one player, the line with the most games first. */
const linesOf = (
	lines: readonly PlayerStatLine[] | undefined,
	id: string | undefined,
) =>
	(lines ?? [])
		.filter(({ player }) => player === id)
		.sort((a, b) => b.games - a.games);

function defaultSeason(
	year: number | null,
	lines: readonly PlayerStatLine[] | undefined,
	player: string,
): StatSeason {
	return year !== null &&
		linesOf(lines, player).some(({ games }) => games >= MIN_GAMES)
		? year
		: "previous";
}

export function useCardStats(
	source: StatsSource,
	player: string,
	other: string | undefined,
	choice: StatChoice,
) {
	const seasons = useStatSeasons(source);
	const ids = other ? [player, other] : [player];
	const previous = useSeasonStats(source, "previous", ids);
	const current = useSeasonStats(
		source,
		seasons.current ?? "previous",
		ids,
		seasons.current !== null,
	);
	const settled =
		choice.season !== undefined ||
		(seasons.ready && (seasons.current === null || current.data !== undefined));
	const season =
		choice.season ??
		defaultSeason(seasons.current, current.data?.lines, player);
	const selected = useSeasonStats(source, season, ids, settled);
	const failure =
		seasons.failure ??
		failedQuery(previous, selected) ??
		(choice.season === undefined && seasons.current !== null
			? failedQuery(current)
			: undefined);
	const lines = linesOf(selected.data?.lines, player);
	const chosen = lines.find(
		({ league, role }) =>
			league === choice.line?.league && role === choice.line.role,
	);
	return {
		failure,
		/** The season is known, though not yet its stats. */
		seasonKnown: settled && previous.data !== undefined,
		ready: settled && Boolean(selected.data && previous.data),
		seasons: seasons.seasons,
		previousYear: previous.data?.year ?? null,
		season,
		lines,
		line: chosen ?? lines[0],
		otherLine: linesOf(selected.data?.lines, other)[0],
	};
}
export type CardStats = ReturnType<typeof useCardStats>;
