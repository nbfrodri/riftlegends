import { MIN_GAMES, type PlayerStatLine } from "@rift-legends/contracts";
import { useState } from "react";
import { PlayerStatsView } from "./player-stats";
import { StatRadar } from "./stat-radar";
import type { StatSeason } from "./stat-text";
import { StatsError } from "./stats-error";
import {
	failedQuery,
	type StatsSource,
	useSeasonStats,
	useStatSeasons,
} from "./stats-queries";

// The stats view of the player card (plan 42, E7): it reads the player's
// lines, and the compared player's, in the chosen season. In a career it
// opens on the season in play once the player has the minimum of games, and
// on last season before (as the comparator, §3.7).

interface Who {
	readonly id: string;
	readonly handle: string;
}

const linesOf = (lines: readonly PlayerStatLine[] | undefined, id: string) =>
	(lines ?? []).filter(({ player }) => player === id);

/** The line with the most games: the one a comparison reads. */
const mainLine = (lines: readonly PlayerStatLine[]) =>
	[...lines].sort((a, b) => b.games - a.games)[0];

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

export function CardStats({
	source,
	player,
	compare,
	initialSeason,
	initialLine,
}: {
	source: StatsSource;
	player: Who;
	/** Another player on the radar; role averages have no stats. */
	compare?: Who | undefined;
	/** The season to open on, such as the one of the leaders it came from. */
	initialSeason?: StatSeason | undefined;
	initialLine?: PlayerStatLine | undefined;
}) {
	const seasons = useStatSeasons(source);
	const ids = compare ? [player.id, compare.id] : [player.id];
	const previous = useSeasonStats(source, "previous", ids);
	const current = useSeasonStats(
		source,
		seasons.current ?? "previous",
		ids,
		seasons.current !== null,
	);
	const [chosen, setChosen] = useState(initialSeason);
	const settled =
		chosen !== undefined ||
		(seasons.ready && (seasons.current === null || current.data !== undefined));
	const season =
		chosen ?? defaultSeason(seasons.current, current.data?.lines, player.id);
	const selected = useSeasonStats(source, season, ids, settled);
	const failure =
		seasons.failure ??
		failedQuery(previous, selected) ??
		(chosen === undefined && seasons.current !== null
			? failedQuery(current)
			: undefined);
	if (failure) return <StatsError {...failure} />;
	if (!settled || !selected.data || !previous.data)
		return <div className="flex-1" />;
	const compared =
		compare && mainLine(linesOf(selected.data.lines, compare.id));
	return (
		<PlayerStatsView
			seasons={seasons.seasons}
			previousYear={previous.data.year}
			season={season}
			onSeasonChange={setChosen}
			initialLine={season === initialSeason ? initialLine : undefined}
			lines={linesOf(selected.data.lines, player.id)}
			radar={(line) => (
				<StatRadar
					season={season}
					series={[
						{ handle: player.handle, line },
						...(compare ? [{ handle: compare.handle, line: compared }] : []),
					]}
				/>
			)}
		/>
	);
}
