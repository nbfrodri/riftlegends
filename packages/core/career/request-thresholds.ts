import {
	PLAYER_REQUEST_RULES,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import { lastDays, stageEnd } from "../competition/calendar-windows";
import type { RunningSeason } from "../competition/handlers";
import { splitsOf } from "../competition/stage-model";
import { max } from "../math/int";
import type { MarketPlayer } from "./market-people";

export const rulesFor = (personality: PlayerPersonality) =>
	PLAYER_REQUEST_RULES[personality];

/**
 * The series of the club's last split to end by `day`, and how many of them
 * a player played.
 */
export function lastSplitOf(season: RunningSeason, team: string, day: number) {
	const league = season.formats.find(
		({ id }) => id === season.graph.teams.get(team)?.competition,
	);
	const played = lastDays(season.calendar, league?.id);
	const splits = (league ? splitsOf(league) : [])
		.map(([, stages]) => ({
			ids: new Set(stages.map(({ id }) => id)),
			end: stages
				.map((stage) => stageEnd(stage, season.year, played))
				.reduce(max, 0),
		}))
		.filter(({ end }) => end <= day)
		.sort((a, b) => a.end - b.end);
	const last = splits.at(-1);
	const series = [...season.records.values()].filter(
		({ competition, stage, teams }) =>
			competition === league?.id &&
			last?.ids.has(stage) &&
			teams.includes(team),
	);
	return (player: string) => {
		const played = series.filter(({ games }) =>
			games.some(({ lines }) => lines.some((line) => line.player === player)),
		);
		return { played: played.length, series: series.length };
	};
}

/**
 * Whether he sat out enough series of the club's last split to
 * end by `day` (R2). Nobody joins between a split's end and the next window.
 */
export function benchedIn(season: RunningSeason, team: string, day: number) {
	const lastSplit = lastSplitOf(season, team, day);
	return (player: string, personality: PlayerPersonality) => {
		const { played, series } = lastSplit(player);
		return (series - played) * rulesFor(personality).benchDivisor > series;
	};
}

/** As for board objectives, the last stage of each split is its playoff. */
export function missedPostseason(season: RunningSeason, team: string) {
	const league = season.formats.find(
		({ id }) => id === season.graph.teams.get(team)?.competition,
	);
	if (!league) return false;
	const finals = new Set(
		splitsOf(league).map(([, stages]) => stages.at(-1)?.id),
	);
	let played = false;
	for (const { competition, stage, teams } of season.records.values()) {
		if (!teams.includes(team)) continue;
		if (competition !== league.id || finals.has(stage)) return false;
		played = true;
	}
	return played;
}

/** Longest contract that could have prompted the request before a renewal. */
export function latestRequestedEnd(player: MarketPlayer, year: number) {
	return rulesFor(player.personality).earlyWagePercent === null
		? year
		: year + 1;
}

export function wantsRenewal(
	personality: PlayerPersonality,
	years: number,
	salary: number,
	fairSalary: number,
) {
	const percent = rulesFor(personality).earlyWagePercent;
	return (
		years <= 1 ||
		(years === 2 && percent !== null && fairSalary * 100 > salary * percent)
	);
}
