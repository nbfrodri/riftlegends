import { max, min } from "../math/int";
import type { FixtureSlot } from "./calendar-fixtures";
import {
	DAILY_CAPACITY,
	DAYS_PER_WEEK,
	type StageWindow,
	type Window,
} from "./calendar-windows";

type Delay =
	| "international-window"
	| "team-busy"
	| "day-full"
	| "rest-day"
	| "weekly-limit"
	| "preserve-capacity";
export interface CalendarSeries {
	readonly id: string;
	readonly teams: FixtureSlot["teams"];
	readonly day: number;
	readonly bestOf?: FixtureSlot["bestOf"];
	readonly groupPoints?: FixtureSlot["groupPoints"];
	readonly explanation: {
		readonly rule: "first-available";
		readonly earliestDay: number;
		readonly skipped: readonly { day: number; reason: Delay }[];
	};
}

export interface Job {
	readonly fixedDay: number | undefined;
	readonly fromDay: number | undefined;
	readonly stage: StageWindow;
	readonly fixture: FixtureSlot;
	readonly after: readonly number[];
	/** The series of its stage it cannot be played before, though it can share its day. */
	readonly notBefore: number | undefined;
	readonly teams: ReadonlySet<string>;
}

const weekOf = (day: number) => (day - (day % DAYS_PER_WEEK)) / DAYS_PER_WEEK;
const isPending = ({ fixture }: Job) => fixture.teams.includes(null);

/** Stages of one parallel group with their own match days, planned together. */
function areParallel(a: StageWindow, b: StageWindow): boolean {
	const group = a.node.stage.parallelGroup;
	return (
		group !== undefined &&
		group === b.node.stage.parallelGroup &&
		a.node.ref.competition === b.node.ref.competition &&
		a.seriesByDay !== undefined &&
		b.seriesByDay !== undefined
	);
}

function conflict(a: Job, b: Job): boolean {
	if (a.stage === b.stage) {
		// Unresolved bracket paths and Swiss rounds are ordered by their feeders.
		return a.fixture.entrants.some((team) => b.fixture.entrants.includes(team));
	}
	if (
		a.stage.node.ref.competition === b.stage.node.ref.competition &&
		a.stage.separateQualifiers &&
		b.stage.separateQualifiers
	)
		return false; // Qualification places are exclusive within an event.
	// Parallel stages have different teams, even before they are known.
	if (areParallel(a.stage, b.stage) && (isPending(a) || isPending(b)))
		return false;
	return [...a.teams].some((team) => b.teams.has(team));
}

const during = ({ startDay, endDay }: Window, day: number) =>
	startDay <= day && day < endDay;

/** The series the stage can play on `day`: those planned, and any after them. */
export const capacityOf = (stage: StageWindow, day: number): number =>
	stage.seriesByDay?.[day - stage.startDay] ?? stage.maxSeriesPerDay;

/** Keeps the first day of each delay. */
function noteDelay(skipped: Map<Delay, number>, reason: Delay, day: number) {
	if (!skipped.has(reason)) skipped.set(reason, day);
}

const seriesOn = (
	{ stage, fixture }: Job,
	day: number,
	earliestDay: number,
	skipped: ReadonlyMap<Delay, number>,
): CalendarSeries => ({
	id: JSON.stringify([
		stage.node.ref.competition,
		stage.node.ref.stage,
		fixture.id,
	]),
	teams: fixture.teams,
	day,
	...(fixture.bestOf === undefined ? {} : { bestOf: fixture.bestOf }),
	...(fixture.groupPoints === undefined
		? {}
		: { groupPoints: fixture.groupPoints }),
	explanation: {
		rule: "first-available",
		earliestDay,
		skipped: [...skipped].map(([reason, skippedDay]) => ({
			day: skippedDay,
			reason,
		})),
	},
});

export function allocate(
	jobs: readonly Job[],
	seasonDays: number,
	absences: ReadonlyMap<string, readonly Window[]>,
	leagues: ReadonlySet<string>,
): CalendarSeries[] | Job {
	const placed: CalendarSeries[] = [];
	const byDay: Job[][] = Array.from({ length: seasonDays }, () => []);
	const stageWeeks = new Map<StageWindow, number[]>();
	for (const { stage } of jobs) stageWeeks.set(stage, []);
	const blackouts = jobs.map((job) =>
		leagues.has(job.stage.node.ref.competition)
			? [...job.teams].flatMap((team) => absences.get(team) ?? [])
			: [],
	);
	const blocked = (index: number, day: number) =>
		blackouts[index]?.some((window) => during(window, day)) ?? false;
	const latest = jobs.map(({ stage }) => stage.endDay - 1);
	// Work backwards so tight successor windows constrain their feeders too.
	for (let index = jobs.length - 1; index >= 0; index--) {
		const job = jobs[index] as Job;
		let day = min(job.fixedDay ?? seasonDays - 1, latest[index] as number);
		while (day >= job.stage.startDay && blocked(index, day)) day--;
		if (day < (job.fixedDay ?? max(job.stage.startDay, job.fromDay ?? 0)))
			return job;
		latest[index] = day;
		for (const before of job.after)
			latest[before] = min(latest[before] as number, day - 1);
	}

	/** Why the job cannot go on `day`, when its stage already plays `played` days that week. */
	function delayOf(
		index: number,
		job: Job,
		day: number,
		played: number,
	): Delay | undefined {
		if (blocked(index, day)) return "international-window";
		const today = byDay[day] as Job[];
		if (today.some((other) => conflict(job, other))) return "team-busy";
		const capacity = capacityOf(job.stage, day);
		if (capacity === 0) return "rest-day";
		const stageCount = today.filter(({ stage }) => stage === job.stage).length;
		const competition = job.stage.node.ref.competition;
		const competitionCount = today.filter(
			({ stage }) => stage.node.ref.competition === competition,
		).length;
		if (competitionCount >= DAILY_CAPACITY || stageCount >= capacity)
			return "day-full";
		if (stageCount === 0 && played >= job.stage.matchDays)
			return "weekly-limit";
	}

	/** After its feeders, in its own week and not before the days asked for. */
	const earliestDayOf = (job: Job) => {
		const { stage, fixture, after, notBefore, fixedDay, fromDay } = job;
		const previous = notBefore === undefined ? undefined : placed[notBefore];
		return after.reduce(
			(day, prior) => max(day, (placed[prior]?.day as number) + 1),
			max(
				stage.startDay + (fixture.earliestWeek ?? 0) * DAYS_PER_WEEK,
				max(fixedDay ?? fromDay ?? 0, previous?.day ?? 0),
			),
		);
	};

	let furthest = 0;
	function place(index: number): boolean {
		const job = jobs[index];
		if (!job) return true;
		furthest = max(furthest, index);
		const { stage } = job;
		const earliestDay = earliestDayOf(job);
		const skipped = new Map<Delay, number>();
		const weeks = stageWeeks.get(stage) as number[];
		for (let day = earliestDay; day <= (latest[index] as number); day++) {
			const today = byDay[day] as Job[];
			const week = weekOf(day);
			const used = weeks[week] ?? 0;
			const delay = delayOf(index, job, day, used);
			if (delay) {
				noteDelay(skipped, delay, day);
				continue;
			}

			if (!today.some((other) => other.stage === stage)) weeks[week] = used + 1;
			today.push(job);
			placed.push(seriesOn(job, day, earliestDay, skipped));
			if (place(index + 1)) return true;
			placed.pop();
			today.pop();
			weeks[week] = used;
			noteDelay(skipped, "preserve-capacity", day);
		}
		return false;
	}
	return place(0) ? placed : (jobs[furthest] as Job);
}
