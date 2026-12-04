// How many series of a day the month view shows (#990): as many lines as fit
// the row the grid gives each week, so the month never scrolls. The heights
// are the ones the day cell draws (calendar-grid.tsx).

/** Padding and bottom border of a day cell. */
const CELL = 13;
/** The line with the day number, «Today» and «N more», and its gap. */
const HEADER = 16 + 4;
/** The line with the leagues of the day, and its gap. */
const LEAGUES = 14 + 4;
/** One series line, and the gap between two of them. */
const LINE = 16;
const GAP = 2;
/** What fits at 1280×720 when the grid has not been measured yet. */
const UNMEASURED = 2;

/** The series lines that fit a day of a month row of `rowHeight` px. */
export function seriesThatFit(rowHeight: number, leagues: boolean): number {
	if (rowHeight <= 0) return UNMEASURED;
	const room = rowHeight - CELL - HEADER - (leagues ? LEAGUES : 0);
	return Math.max(1, Math.floor((room + GAP) / (LINE + GAP)));
}
