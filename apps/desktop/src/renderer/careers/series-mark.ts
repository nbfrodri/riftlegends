import type { CoreFact } from "../../shared/bridge";
import type { Presentation } from "../draft/session";
import { seenMarks } from "./seen-marks";

// What the user was looking at in the series of each career (#2239), by the
// career's id. The core has already scored a map while its replay or its
// result is on screen, so its save alone would skip them on reopening. Kept
// with the settings of the app: without it, the series goes on at the next step.

export interface SeriesMark {
	/** The position of the career's next fact: any other save drops the mark. */
	readonly position: number;
	readonly series: string;
	/** The series' first fact: the core gives none back once it is decided. */
	readonly started: CoreFact;
	readonly presentation: Presentation;
}

const presentations: readonly unknown[] = [
	"side",
	"match",
	"result",
	"roles",
] satisfies Presentation[];

const isSeriesMark = (value: unknown): value is SeriesMark => {
	if (typeof value !== "object" || value === null) return false;
	const mark = value as Partial<SeriesMark>;
	return (
		Number.isSafeInteger(mark.position) &&
		typeof mark.series === "string" &&
		mark.started?.type === "series.started" &&
		presentations.includes(mark.presentation)
	);
};

const seriesMarks = seenMarks("riftlegends.series.mark", isSeriesMark);

/** What `career`, reopened at `position`, was showing of its series. */
export function markedSeries(career: string, position: number) {
	const mark = seriesMarks.get()[career];
	return mark?.position === position ? mark : undefined;
}

/** Keeps `mark` for `career`, or forgets the one it had. */
export function markSeries(career: string, mark: SeriesMark | undefined) {
	const { [career]: known, ...others } = seriesMarks.get();
	if (mark) seriesMarks.set({ ...others, [career]: mark });
	else if (known) seriesMarks.set(others);
}
