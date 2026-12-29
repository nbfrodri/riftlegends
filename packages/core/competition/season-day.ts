import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Command, RunningSeason, SeasonSession } from "./handlers";
import {
	closeDay,
	continueDayLog,
	openDayLog,
	recordSeries,
	type Slot,
	slotSeries,
} from "./season-play";
import { simulateSeasonSeries } from "./season-series";
import { projectSchedule } from "./season-views";

/**
 * Plays the series of `slots` that the log lacks. It stops at the user's one,
 * which comes back as `waiting`, or after `maxSeries`, with `partial`.
 */
function playSlots(
	season: RunningSeason,
	log: ReturnType<typeof openDayLog>,
	slots: readonly Slot[],
	maxSeries = Number.POSITIVE_INFINITY,
) {
	let playing = 0;
	for (const slot of slots) {
		if (log.records.has(slot.id)) continue;
		const { competition, stage } = slot;
		const series = slotSeries(season, slot);
		if (!series) return reject("invalid-stage-ref", { competition, stage });
		// The user's series is a stop: nothing after it that day plays before
		// it does; the next playDay of the day plays the rest (#1035).
		if (season.humanTeam && series.fixture.teams.includes(season.humanTeam))
			return { ok: true as const, waiting: slot };
		if (playing >= maxSeries) return { ok: true as const, partial: true };
		const played = simulateSeasonSeries(
			season.content,
			series.fixture,
			series.seed,
			series.fearless,
			series.seriesStage,
		);
		if (!played.ok) return played;
		recordSeries(season.content, log, slot, series, played);
		playing++;
	}
	return { ok: true as const };
}

/**
 * Plays the series of a day, at most `maxSeries` of them per command, up to
 * the user's series, which waits pending. The partial log waits in the
 * session; the day closes with its last series before the user's or of the
 * day, and the facts of all the batches together are those of that stretch.
 */
export function playDay(
	state: SeasonSession,
	{ day, maxSeries }: Command<"season.playDay">,
): Outcome<SeasonSession> {
	const { season } = state;
	if (!season) return reject("wrong-action", { expected: "season.create" });
	const schedule = projectSchedule(season).filter(
		({ status }) => status !== "played",
	);
	const nextDay = schedule[0]?.day;
	if (nextDay !== day)
		return reject("wrong-action", { expected: nextDay ?? "season.create" });
	const log =
		state.dayLog?.day === day
			? continueDayLog(season, state.dayLog.log)
			: openDayLog(season);
	const before = log.facts.length;
	const today = schedule.filter((slot) => slot.day === day);
	const stretch = playSlots(season, log, today, maxSeries);
	if (!stretch.ok) return stretch;
	if (stretch.partial) return partial(state, day, log, before);
	const { waiting } = stretch;
	if (waiting?.id === season.pending && !log.facts.length)
		return reject("wrong-action", { expected: "season.playSeries" });
	if (waiting) log.facts.push(...pendingFact(season, waiting));
	const closed = closeDay(season, log, day);
	if (!closed.ok) return closed;
	const { dayLog: _done, ...rest } = state;
	return {
		ok: true,
		state: { ...rest, season: { ...closed.season, pending: waiting?.id } },
		facts: log.facts.slice(before),
	};
}

function pendingFact(season: RunningSeason, slot: Slot): Emitted[] {
	const fixture = slotSeries(season, slot)?.fixture;
	if (!fixture) return [];
	return [
		{
			type: "competition.seriesPending",
			competition: slot.competition,
			stage: slot.stage,
			day: slot.day,
			round: fixture.round,
			series: slot.id,
			teams: fixture.teams,
		},
	];
}

const partial = (
	state: SeasonSession,
	day: number,
	log: ReturnType<typeof openDayLog>,
	before: number,
): Outcome<SeasonSession> => ({
	ok: true,
	state: { ...state, dayLog: { day, log } },
	facts: log.facts.slice(before) as Emitted[],
});
