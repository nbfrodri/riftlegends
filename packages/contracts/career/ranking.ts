/** Absolute distance. A better place or more points both mean "up". */
interface Change {
	readonly direction: "up" | "down" | "same" | "new";
	readonly value: number;
}

interface RankingDate {
	readonly year: number;
	/** Null for the initial ranking. The first calendar week is zero. */
	readonly week: number | null;
}

interface Standing {
	readonly place: number;
	readonly points: number;
}

/** Score from this team's side. Expected result and multiplier use scale 10,000. */
interface Series {
	readonly year: number;
	readonly week: number;
	readonly opponent: string;
	readonly competition: string;
	readonly stage: string;
	readonly score: readonly [number, number];
	readonly before: number;
	readonly expected: number;
	readonly k: number;
	readonly m: number;
	readonly change: Change;
}

interface RankingRow extends Standing {
	readonly team: string;
	readonly region: string;
	readonly placeChange: Change;
	readonly pointsChange: Change;
	readonly bestPlace: number;
	/** Last five official results through the displayed week, newest first. */
	readonly form: readonly ("win" | "loss")[];
	/** All series of the displayed week, newest first. */
	readonly series: readonly Series[];
}

export interface CareerRanking extends RankingDate {
	readonly rows: readonly RankingRow[];
}

export interface CareerHomeRanking {
	readonly rows: readonly Pick<RankingRow, "team" | "place" | "placeChange">[];
	readonly rival: number | null;
}

export interface CareerTeamRanking {
	readonly team: string;
	/** Oldest first. Just the initial standing until a week closes. */
	readonly weeks: readonly (RankingDate & Standing)[];
	/** Latest five official series in closed weeks, newest first; none if it has not played. */
	readonly series: readonly Series[];
}
