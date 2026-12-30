import type { FixtureSlot } from "./calendar-fixtures";

// The order in which a stage with its own match days plays its series (#2246):
// matchday by matchday, so the number of a matchday only grows with the days.
// Two matchdays can share a day if no team plays twice that day.

/** How many times the teams of `series` play in `others`. */
const played = ({ entrants }: FixtureSlot, others: readonly FixtureSlot[]) =>
	others
		.flatMap((other) => other.entrants)
		.filter((team) => entrants.includes(team)).length;

/** The series of `left` that can be played `today`, by how busy their week is. */
const playable = (
	left: readonly FixtureSlot[],
	today: readonly FixtureSlot[],
	thisWeek: readonly FixtureSlot[],
) =>
	left
		.filter((series) => played(series, today) === 0)
		.sort((a, b) => played(a, thisWeek) - played(b, thisWeek));

/**
 * The series of `matchdays` in order. Within one, each day takes first the
 * series that can fill it whose teams have played the least that week.
 * Days count from the stage's first; `capacity` is how many series each plays.
 */
export function matchdayOrder(
	matchdays: readonly (readonly FixtureSlot[])[],
	capacity: (day: number) => number,
	weekOf: (day: number) => number,
): readonly FixtureSlot[] {
	const order: FixtureSlot[] = [];
	let day = 0;
	let today: FixtureSlot[] = [];
	let thisWeek: FixtureSlot[] = [];
	for (const matchday of matchdays) {
		const left = [...matchday];
		while (left.length) {
			const [next] =
				today.length < capacity(day) ? playable(left, today, thisWeek) : [];
			if (next) {
				left.splice(left.indexOf(next), 1);
				order.push(next);
				today.push(next);
				thisWeek.push(next);
				continue;
			}
			day++;
			today = [];
			if (weekOf(day) !== weekOf(day - 1)) thisWeek = [];
		}
	}
	return order;
}
