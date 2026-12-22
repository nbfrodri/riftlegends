import type { competitionViews } from "@rift-legends/contracts";
import { competitionName, stageRowOf, stageText } from "../names";

// The words of the team page (plan 31, U8): results said in full, for the
// tooltip and screen readers, and times as minutes and seconds.

export type TeamProfile = ReturnType<typeof competitionViews.teamProfile.parse>;
export type TeamSeries = TeamProfile["series"][number];

type Translate = (
	key:
		| "competition.team.result.won"
		| "competition.team.result.lost"
		| "competition.team.result.wonSpoken"
		| "competition.team.result.lostSpoken",
	options: { a: number; b: number; team: string },
) => string;

/** A finished series from one team's side. */
interface Result {
	readonly score: readonly [number, number];
	readonly opponent: string;
}

const wonBy = ({ score: [a, b] }: Result) => a > b;

const resultValues = (series: Result, teamName: (id: string) => string) => ({
	a: series.score[0],
	b: series.score[1],
	team: teamName(series.opponent),
});

/** «Won 2 – 1 against Shoal», as the tooltip shows it. */
export const resultText = (
	t: Translate,
	series: Result,
	teamName: (id: string) => string,
) =>
	t(
		`competition.team.result.${wonBy(series) ? "won" : "lost"}`,
		resultValues(series, teamName),
	);

/** «Won 2 to 1 against Shoal», as a screen reader hears it (#1499). */
export const spokenResult = (
	t: Translate,
	series: Result,
	teamName: (id: string) => string,
) =>
	t(
		`competition.team.result.${wonBy(series) ? "wonSpoken" : "lostSpoken"}`,
		resultValues(series, teamName),
	);

/** Seconds as «31:05». */
export function minutes(seconds: number) {
	const rest = seconds % 60;
	return `${Math.floor(seconds / 60)}:${String(rest).padStart(2, "0")}`;
}

/** Damage to champions per minute, rounded; `null` before any second played. */
export const dpmOf = ({
	damage,
	seconds,
}: {
	damage: number;
	seconds: number;
}) =>
	seconds > 0 ? Math.floor((damage * 120 + seconds) / (2 * seconds)) : null;

/**
 * `total / count` rounded half up to `digits` decimals, written in the
 * language; `null` without a game to divide by.
 */
export function average(
	total: number,
	count: number,
	language: string,
	digits = 1,
) {
	if (count <= 0) return null;
	const scale = 10 ** digits;
	const scaled = Math.floor((total * scale * 2 + count) / (2 * count));
	return new Intl.NumberFormat(language, {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(scaled / scale);
}

/**
 * KDA of a total as one ratio: (kills + assists) per death with one decimal,
 * and kills plus assists when there are no deaths, as gol.gg does (#1729).
 */
export const kdaRatio = (
	{
		kills,
		deaths,
		assists,
	}: { kills: number; deaths: number; assists: number },
	language: string,
) => average(kills + assists, Math.max(deaths, 1), language) ?? "";

/** Share of games won, a whole number; `null` before the first game. */
export const winPercent = (won: number, lost: number) =>
	won + lost > 0
		? Math.floor((won * 200 + won + lost) / (2 * (won + lost)))
		: null;

type Overview = Parameters<typeof stageRowOf>[0];
type NameTranslate = Parameters<typeof competitionName>[0] &
	Parameters<typeof stageText>[0];

/** «LCK, Winter Split, Grupo A»: competition and stage with their real names. */
export const whereText = (
	t: NameTranslate,
	overview: Overview,
	series: { competition: string; stage: string },
) =>
	`${competitionName(t, series.competition)}, ${stageText(t, stageRowOf(overview, series))}`;
