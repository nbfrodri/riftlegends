import {
	MIN_GAMES,
	type PlayerStatLine,
	type Role,
} from "@rift-legends/contracts";
import { useEffect, useMemo, useRef } from "react";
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
export const linesOf = (
	lines: readonly PlayerStatLine[] | undefined,
	id: string | undefined,
) =>
	(lines ?? [])
		.filter(({ player }) => player === id)
		.sort((a, b) => b.games - a.games);

function chosenLine(
	lines: readonly PlayerStatLine[],
	player: string,
	visible: { player: string; choice: StatChoice },
) {
	const { line } = visible.choice;
	if (visible.player !== player || !line) return lines[0];
	return (
		lines.find(
			({ league, role }) => league === line.league && role === line.role,
		) ?? lines[0]
	);
}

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

interface Answer {
	/** Whose it is. */
	readonly of: string;
	readonly other: string | undefined;
	readonly otherLine: PlayerStatLine | undefined;
}

/**
 * Until the core answers, the last answer about the same player stays, under
 * the season it is of. The figures of another rival never do, and an error is
 * about what was asked.
 */
function useKept<T extends Answer>(answer: T, ready: boolean, failed: boolean) {
	const last = useRef<T>(null);
	useEffect(() => {
		if (ready) last.current = answer;
	});
	const kept = last.current;
	if (ready) return { ...answer, awaitsOther: false };
	if (failed || kept?.of !== answer.of) return undefined;
	return kept.other === answer.other
		? { ...kept, awaitsOther: false }
		: { ...kept, otherLine: undefined, awaitsOther: true };
}

function subjects(player: string, other?: string, extra?: readonly string[]) {
	return other ? [player, other, ...(extra ?? [])] : [player];
}

export function useCardStats(
	source: StatsSource,
	player: string,
	other: string | undefined,
	choice: StatChoice,
	extra?: readonly string[],
) {
	const seasons = useStatSeasons(source);
	const ids = useMemo(
		() => subjects(player, other, extra),
		[player, other, extra],
	);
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
	// The comparer keeps the batch, including when its first column is removed.
	const of = `${source.sessionId} ${extra ? "comparison" : player}`;
	const answer = {
		of,
		player,
		choice,
		ids,
		allLines: selected.data?.lines,
		other,
		seasons: seasons.seasons,
		previousYear: previous.data?.year ?? null,
		season,
		otherLine: linesOf(selected.data?.lines, other)[0],
	};
	const ready = settled && Boolean(selected.data && previous.data);
	const shown = useKept(answer, ready, failure !== undefined);
	const visible = shown ?? { ...answer, awaitsOther: false };
	const lines = linesOf(visible.allLines, player);
	return {
		...visible,
		lines,
		line: chosenLine(lines, player, visible),
		failure,
		/** The season is known, though not yet its stats. */
		seasonKnown: Boolean(shown) || (settled && previous.data !== undefined),
		ready: shown !== undefined,
	};
}
export type CardStats = ReturnType<typeof useCardStats>;
