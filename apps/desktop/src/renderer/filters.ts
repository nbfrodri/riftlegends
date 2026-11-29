// Helpers shared by the Market (#385) and Database (#443) filters (#662).

/** Both ends included; a missing end is open. */
export type Range = { min?: number; max?: number };

export const inRange = (value: number, { min, max }: Range) =>
	(min === undefined || value >= min) && (max === undefined || value <= max);

/** A list with items, a range with an end or any value but null. */
const isActive = (value: unknown) =>
	Array.isArray(value)
		? value.length > 0
		: typeof value === "object" && value !== null
			? Object.values(value).some((end) => end !== undefined)
			: value !== null;

/** The filters in use, in the order of `empty` (the order of the panel). */
export const activeKeys = <Filters extends object>(
	empty: Filters,
	filters: Filters,
) =>
	(Object.keys(empty) as (keyof Filters)[]).filter((key) =>
		isActive(filters[key]),
	);
