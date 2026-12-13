// Which team of a series goes on the left (#1499, user's decision of 13-12):
// the user's team, for the whole series and on every screen; in a series the
// user does not play, the series' own order (A, then B). The side of each map
// is told by colour, never by place.

/** Places of the series' teams from left to right: `[0, 1]` or `[1, 0]`. */
export type SeriesOrder = readonly [0, 1] | readonly [1, 0];

const KEPT: SeriesOrder = [0, 1];
const SWAPPED: SeriesOrder = [1, 0];

export function seriesOrder(
	teams: readonly [string | null | undefined, string | null | undefined],
	mine: string | null | undefined,
): SeriesOrder {
	return mine && teams[1] === mine ? SWAPPED : KEPT;
}

/** A pair that follows the series' teams (the teams, their wins), left to right. */
export function inSeriesOrder<T>(
	pair: readonly [T, T],
	teams: readonly [string | null | undefined, string | null | undefined],
	mine: string | null | undefined,
): readonly [T, T] {
	const [left, right] = seriesOrder(teams, mine);
	return [pair[left], pair[right]];
}

/** The series' two teams, left to right. */
export const teamsInOrder = (
	teams: readonly [string, string],
	mine: string | null | undefined,
) => inSeriesOrder(teams, teams, mine);

/** A score as it is shown: «1 – 0». A screen reader hears `draft.score.spoken`. */
export const scoreText = (left: number, right: number) => `${left} – ${right}`;
