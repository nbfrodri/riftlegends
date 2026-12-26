import { max } from "../math/int";
import { drawStatuses } from "./draw-view";
import type { RunningSeason } from "./handlers";
import { extraPlaces } from "./region-seats";
import { nextSlot, slotById } from "./season-views";
import { stageKey } from "./stage-model";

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

/** The `season.overview` query (plan 31, Q1). */
export function seasonOverview(season: RunningSeason | undefined) {
	if (!season) return { year: 0, day: null, competitions: [] };
	const windows = new Map(
		season.calendar.map(({ ref, startDay, endDay }) => [
			stageKey(ref),
			{ startDay, endDay },
		]),
	);
	const next = nextSlot(season);
	// The user's series may open its stage's first day: the day has begun, so
	// the stage is live with nothing played yet (#1035).
	const waiting =
		season.pending === undefined ? undefined : slotById(season, season.pending);
	const started = waiting && stageKey(waiting);
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const competitions = season.formats.map(({ id }) => {
		const nodes = [...season.graph.nodes.entries()]
			.filter(([, node]) => node.ref.competition === id)
			.sort(([, a], [, b]) => a.stageIndex - b.stageIndex);
		const stages = nodes.map(([key, node]) => {
			const progress = season.stages.get(key);
			const status: Status = progress?.done
				? "finished"
				: progress?.played.length || key === started
					? "live"
					: "pending";
			return {
				stage: node.ref.stage,
				play: node.stage.play.type,
				...(node.stage.name && { name: node.stage.name }),
				status,
				...(windows.get(key) ?? { startDay: 0, endDay: 0 }),
			};
		});
		const statuses = new Set(stages.map(({ status }) => status));
		const status: Status =
			statuses.size === 1 && statuses.has("finished")
				? "finished"
				: statuses.size === 1 && statuses.has("pending")
					? "pending"
					: "live";
		const [lastKey, lastNode] = nodes.at(-1) ?? [];
		const lastProgress = lastKey ? season.stages.get(lastKey) : undefined;
		const liveKey = nodes.find(([key]) => {
			const progress = season.stages.get(key);
			return progress && !progress.done && progress.played.length;
		})?.[0];
		const top = liveKey ? season.stages.get(liveKey) : undefined;
		const leader = !season.graph.nodes.get(liveKey ?? "")?.bracket
			? top?.standings.rows[0]
			: undefined;
		const champion =
			status === "finished" && lastNode
				? (lastProgress?.bracket?.champion ??
					lastProgress?.standings.rows[0]?.team)
				: undefined;
		return {
			id,
			status,
			...(leader && {
				leader: {
					team: leader.team,
					seriesWins: leader.seriesWins,
					seriesLosses: leader.seriesLosses,
				},
			}),
			...(champion && { champion }),
			...extraPlacesAt(season, id),
			stages,
			draws: drawStatuses(season, id),
		};
	});
	return { year: season.year, day: next?.day ?? null, competitions };
}
