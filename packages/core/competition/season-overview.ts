import { max } from "../math/int";
import type { CalendarStage } from "./calendar";
import { drawStatuses } from "./draw-view";
import type { RunningSeason } from "./handlers";
import { extraPlaces } from "./region-seats";
import {
	isUnusedReservation,
	localFixtureId,
	type StageProgress,
} from "./season-stages";
import { nextSlot, slotById } from "./season-views";
import { type StageNode, stageKey } from "./stage-model";

type Status = "pending" | "live" | "finished";

/** Who won the extra places of an event, and whether the user's league did. */
function extraPlacesAt(
	{ graph, outcomes, calendar, playedDays, humanTeam }: RunningSeason,
	event: string,
) {
	const extra = extraPlaces(graph, event, outcomes);
	if (!extra) return undefined;
	const league = graph.teams.get(humanTeam ?? "")?.competition;
	const day = calendar
		.filter(({ ref }) => ref.competition === extra.by)
		.flatMap(({ series }) => series.map(({ id }) => playedDays.get(id) ?? 0))
		.reduce(max, 0);
	return {
		extraPlaces: {
			...extra,
			day,
			leagues: extra.leagues.map((entry) => ({
				...entry,
				mine: entry.league === league,
			})),
		},
	};
}

function stageStatus(
	progress: StageProgress | undefined,
	started: boolean,
): Status {
	if (progress?.done) return "finished";
	return progress?.played.length || started ? "live" : "pending";
}

/** The status its stages share, or live. */
function competitionStatus(stages: readonly { readonly status: Status }[]) {
	const statuses = new Set(stages.map(({ status }) => status));
	const [only] = statuses;
	return only && statuses.size === 1 ? only : "live";
}

/** The first of the table of the stage in play, unless it is a bracket. */
function leaderOf(
	{ stages }: RunningSeason,
	nodes: readonly (readonly [string, StageNode])[],
) {
	const live = nodes.find(([key]) => {
		const progress = stages.get(key);
		return progress && !progress.done && progress.played.length;
	});
	if (!live || live[1].bracket) return undefined;
	const row = stages.get(live[0])?.standings.rows[0];
	return (
		row && {
			team: row.team,
			seriesWins: row.seriesWins,
			seriesLosses: row.seriesLosses,
		}
	);
}

/**
 * The days of the first and last series of a stage: those played and those the
 * calendar keeps for the rest, which a tiebreaker or a round that is not needed
 * can still move. Without any, the days its format allows (#2233).
 */
function stageDates(
	{ stages }: RunningSeason,
	{ ref, startDay, endDay, series }: CalendarStage,
) {
	const progress = stages.get(stageKey(ref));
	const isUsed = ({ id }: (typeof series)[number]) =>
		!isUnusedReservation(progress, localFixtureId(id));
	return {
		startDay: series.find(isUsed)?.day ?? startDay,
		// The end of the weeks of the format is not one of its days.
		endDay: [...series].reverse().find(isUsed)?.day ?? endDay - 1,
	};
}

/** The `season.overview` query (plan 31, Q1). */
export function seasonOverview(season: RunningSeason | undefined) {
	if (!season) return { year: 0, day: null, competitions: [] };
	const dates = new Map(
		season.calendar.map((entry) => [
			stageKey(entry.ref),
			stageDates(season, entry),
		]),
	);
	const next = nextSlot(season);
	// The user's series may open its stage's first day: the day has begun, so
	// the stage is live with nothing played yet (#1035).
	const waiting =
		season.pending === undefined ? undefined : slotById(season, season.pending);
	const started = waiting && stageKey(waiting);
	const competitions = season.formats.map(({ id }) => {
		const nodes = [...season.graph.nodes.entries()]
			.filter(([, node]) => node.ref.competition === id)
			.sort(([, a], [, b]) => a.stageIndex - b.stageIndex);
		const stages = nodes.map(([key, node]) => {
			const progress = season.stages.get(key);
			return {
				stage: node.ref.stage,
				play: node.stage.play.type,
				...(node.stage.name && { name: node.stage.name }),
				status: stageStatus(progress, key === started),
				...(dates.get(key) ?? { startDay: 0, endDay: 0 }),
			};
		});
		const status = competitionStatus(stages);
		const last = season.stages.get(nodes.at(-1)?.[0] ?? "");
		const leader = leaderOf(season, nodes);
		const champion =
			status === "finished"
				? (last?.bracket?.champion ?? last?.standings.rows[0]?.team)
				: undefined;
		return {
			id,
			status,
			...(leader && { leader }),
			...(champion && { champion }),
			...extraPlacesAt(season, id),
			stages,
			draws: drawStatuses(season, id),
		};
	});
	return { year: season.year, day: next?.day ?? null, competitions };
}
