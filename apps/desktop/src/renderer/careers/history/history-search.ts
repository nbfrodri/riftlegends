export const VIEWS = ["year", "wall", "allPro"] as const;
export type View = (typeof VIEWS)[number];

/** What the history shows; whatever is missing, by default. */
export interface HistorySearch {
	readonly view?: Exclude<View, "year">;
	readonly year?: number;
	/** The one on the front page or, among the best of the year, its league. */
	readonly competition?: string;
	/** Which of its titles, from the first one. */
	readonly edition?: number;
	/** The one that is lit up on the wall. */
	readonly club?: string;
}

const text = (value: unknown) =>
	typeof value === "string" ? value : undefined;
const count = (value: unknown) =>
	typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: undefined;

export function parseHistorySearch(
	search: Record<string, unknown>,
): HistorySearch {
	const view = VIEWS.find((one) => one === search.view);
	const year = count(search.year);
	const competition = text(search.competition);
	const edition = count(search.edition);
	const club = text(search.club);
	return {
		...(view && view !== "year" && { view }),
		...(year !== undefined && { year }),
		...(competition !== undefined && { competition }),
		...(edition !== undefined && { edition }),
		...(club !== undefined && { club }),
	};
}
