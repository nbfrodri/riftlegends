import type { CoreFact } from "../../shared/bridge";
import type { Presentation } from "../draft/session";
import type { Seen } from "./board-meeting";
import { seenMarks } from "./seen-marks";

// What the user was looking at in the series of each career (#2239), by the
// career's id. The core has already scored a map while its replay or its
// result is on screen, so its save alone would skip them on reopening. Kept
// with the settings of the app: without it, the series goes on at the next step.

/**
 * The career as it was before the series: its last map can close a day and
 * resolve what the board asked for, which nothing tells until the user has
 * seen it.
 */
export interface BeforeSeries {
	readonly date: string;
	/** How many messages waited for the user's answer. */
	readonly mail: number;
	/** The meetings held, and the places at events told. */
	readonly meetings: Seen;
	readonly places: readonly string[];
}

export interface SeriesMark {
	/** The position of the career's next fact when it was kept. */
	readonly position: number;
	readonly series: string;
	/** The series' first fact: the core gives none back once it is decided. */
	readonly started: CoreFact;
	readonly presentation: Presentation;
	readonly before?: BeforeSeries | undefined;
}

const presentations: readonly unknown[] = [
	"side",
	"match",
	"result",
	"roles",
] satisfies Presentation[];

const isBefore = (value: unknown): value is BeforeSeries => {
	const before = value as Partial<BeforeSeries> | null;
	return (
		typeof before?.date === "string" &&
		Number.isSafeInteger(before.mail) &&
		Array.isArray(before.meetings?.verdicts) &&
		Array.isArray(before.places)
	);
};

const isSeriesMark = (value: unknown): value is SeriesMark => {
	if (typeof value !== "object" || value === null) return false;
	const mark = value as Partial<SeriesMark>;
	return (
		Number.isSafeInteger(mark.position) &&
		typeof mark.series === "string" &&
		mark.started?.type === "series.started" &&
		presentations.includes(mark.presentation) &&
		(mark.before === undefined || isBefore(mark.before))
	);
};

/** «Restablecer ajustes» keeps it: it is where the career is, not a setting. */
export const SERIES_MARK_KEY = "riftlegends.series.mark";

const seriesMarks = seenMarks(SERIES_MARK_KEY, isSeriesMark);

/**
 * What `career`, reopened at `position`, was showing of its series. Behind it,
 * only a map whose answer never came back: the app closed while the core
 * played it. Any other mark is of a save that is gone, as after a restore.
 */
export function markedSeries(career: string, position: number) {
	const mark = seriesMarks.get()[career];
	if (!mark) return undefined;
	const unanswered = mark.presentation === "match" && mark.position < position;
	return mark.position === position || unanswered ? mark : undefined;
}

/** Keeps `mark` for `career`, or forgets the one it had. */
export function markSeries(career: string, mark: SeriesMark | undefined) {
	const { [career]: known, ...others } = seriesMarks.get();
	if (mark) seriesMarks.set({ ...others, [career]: mark });
	else if (known) seriesMarks.set(others);
}
