import type { RunningSeason } from "./handlers";
import { bracketRounds, seriesRound } from "./schedule-rounds";
import { isUnusedReservation, localFixtureId } from "./season-stages";
import { type StageNode, stageKey } from "./stage-model";

export type CalendarEntry = RunningSeason["calendar"][number];
export type Reservation = CalendarEntry["series"][number];

/** The Bo of a series not paired yet, when its format fixes it. */
function plannedBestOf(play: StageNode["stage"]["play"] | undefined) {
	if (play?.type === "roundRobin") return play.bestOf;
	if (play?.type === "groups") return play.inner.bestOf;
	if (play?.type === "swiss" && play.bestOf === play.decisiveBestOf)
		return play.bestOf;
	return undefined;
}

/** A series is played, ready (both teams known) or pending. */
function slotStatus(played: boolean, ready: boolean) {
	if (played) return "played" as const;
	return ready ? ("ready" as const) : ("pending" as const);
}

/** One calendar entry's reservations as schedule slots, with their status. */
export function projectEntry(season: RunningSeason, { ref }: CalendarEntry) {
	const key = stageKey(ref);
	const stage = season.stages.get(key);
	const completed = new Map(
		stage?.played.map((result) => [result.fixture.id, result]),
	);
	const upcoming = new Map(
		stage?.fixtures.map((fixture) => [fixture.id, fixture]),
	);
	const node = season.graph.nodes.get(key);
	const bracket = node?.bracket;
	const rounds = bracket && bracketRounds(bracket);
	const formats = new Map(
		bracket?.matches.map((match) => [match.id, match.bestOf]),
	);
	const planned = plannedBestOf(node?.stage.play);
	return (slot: Reservation) => {
		const id = localFixtureId(slot.id);
		if (isUnusedReservation(stage, id)) return undefined;
		const played = completed.get(id);
		const ready = upcoming.get(id);
		const fixture = played?.fixture ?? ready;
		const bestOf = slot.bestOf ?? formats.get(id) ?? planned;
		const round = rounds?.get(id) ?? seriesRound(id);
		return {
			...slot,
			...ref,
			...(bestOf !== undefined && { bestOf }),
			// The series of a bracket, as `competition.bracket` names it.
			...(bracket && { match: id }),
			...(fixture && {
				teams: fixture.teams,
				bestOf: fixture.bestOf,
				priority: fixture.priority,
				tiebreaker: fixture.tiebreaker ?? false,
			}),
			...(round && { round }),
			...(played && {
				winner: played.winner,
				score: [played.result.winsA, played.result.winsB] as const,
			}),
			status: slotStatus(played !== undefined, ready !== undefined),
		};
	};
}
