import { min } from "../math/int";
import type { FixtureSlot } from "./calendar-fixtures";

// The order in which a stage with its own match days plays its series (#2246):
// matchday by matchday, so the number of a matchday only grows with the days.
// Two matchdays can share a day if no team plays twice that day, so which
// series of a matchday go on its last day is chosen by looking at the next.

/** The matchdays played so far, by the day and the series of the last one. */
interface Plan {
	readonly order: readonly FixtureSlot[];
	readonly day: number;
	/** The series of `day`, which the next matchday can share. */
	readonly today: readonly FixtureSlot[];
}

type Capacity = (day: number) => number;

const sharesTeam = (a: FixtureSlot, b: FixtureSlot) =>
	a.entrants.some((team) => b.entrants.includes(team));

/** Every way to take `count` of `items`, each in their order. */
function choices<T>(items: readonly T[], count: number): (readonly T[])[] {
	if (count === 0) return [[]];
	return items.flatMap((item, index) =>
		choices(items.slice(index + 1), count - 1).map((rest) => [item, ...rest]),
	);
}

/** The day `count` series from the start of `day` end, and how many are on it. */
function endOf(count: number, day: number, capacity: Capacity) {
	let left = count;
	let at = day;
	while (left > capacity(at)) {
		left -= capacity(at);
		at++;
	}
	return { day: at, last: left };
}

/** The plans that add `matchday` with `shared` of its series on the day of `plan`. */
function withShared(
	plan: Plan,
	matchday: readonly FixtureSlot[],
	shared: number,
	capacity: Capacity,
): Plan[] {
	const free = matchday.filter(
		(series) => !plan.today.some((other) => sharesTeam(series, other)),
	);
	if (shared === matchday.length)
		return free.length < shared
			? []
			: [
					{
						order: [...plan.order, ...matchday],
						day: plan.day,
						today: [...plan.today, ...matchday],
					},
				];
	const { day, last } = endOf(matchday.length - shared, plan.day + 1, capacity);
	return choices(matchday, last).flatMap((today) => {
		const first = free
			.filter((series) => !today.includes(series))
			.slice(0, shared);
		if (first.length < shared) return [];
		const rest = matchday.filter(
			(series) => !first.includes(series) && !today.includes(series),
		);
		return [
			{ order: [...plan.order, ...first, ...rest, ...today], day, today },
		];
	});
}

/** The plans that add `matchday` and leave the least room of that day empty. */
function extend(
	plan: Plan,
	matchday: readonly FixtureSlot[],
	capacity: Capacity,
): Plan[] {
	const room = capacity(plan.day) - plan.today.length;
	for (let shared = min(room, matchday.length); shared > 0; shared--) {
		const plans = withShared(plan, matchday, shared, capacity);
		if (plans.length) return plans;
	}
	return withShared(plan, matchday, 0, capacity);
}

const isSooner = (a: Plan, b: Plan) =>
	a.day < b.day || (a.day === b.day && a.today.length < b.today.length);

/** One plan for each set of last series: the one that ends the soonest. */
function soonest(plans: readonly Plan[]): Plan[] {
	const best = new Map<string, Plan>();
	for (const plan of plans) {
		const key = plan.today.map(({ id }) => id).join();
		const known = best.get(key);
		if (!known || isSooner(plan, known)) best.set(key, plan);
	}
	return [...best.values()];
}

/**
 * The series of `matchdays`, in the order that ends the soonest when each day
 * plays at most `capacity(day)` of them. Each day counts from the stage's first.
 */
export function matchdayOrder(
	matchdays: readonly (readonly FixtureSlot[])[],
	capacity: Capacity,
): readonly FixtureSlot[] {
	let plans: readonly Plan[] = [{ order: [], day: 0, today: [] }];
	for (const matchday of matchdays)
		plans = soonest(plans.flatMap((plan) => extend(plan, matchday, capacity)));
	const [first, ...others] = plans;
	return (
		others.reduce(
			(best, plan) => (best && isSooner(plan, best) ? plan : best),
			first,
		)?.order ?? []
	);
}
