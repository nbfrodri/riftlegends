import type { RecentHonours } from "../market/factors";
import type { MarketState } from "./market-people";
import { type CareerRows, careerRecords } from "./player-record";

// What a player has won lately, for his market value (plan 30, D6 of fans and
// prestige; #2020): the real honours before the career and its own after.

/** The last seasons that closed; what is won in the one in play counts too. */
const CLOSED_SEASONS = 2;
const NO_ROWS: CareerRows = {
	honours: [],
	placings: [],
	rosters: [],
	players: [],
	teams: [],
};

interface Known {
	readonly rows: CareerRows;
	readonly year: number;
	readonly of: (player: string) => RecentHonours;
}
/** The last answer of each career, by its copy of the content. */
const known = new WeakMap<object, Known>();

function readRecent(
	{ career, season: { year } }: MarketState,
	rows: CareerRows,
): Known["of"] {
	const isRecent = (row: { readonly year: number }) =>
		row.year >= year - CLOSED_SEASONS;
	const recordOf = careerRecords(career, {
		honours: rows.honours.filter(isRecent),
		placings: rows.placings.filter(isRecent),
		rosters: rows.rosters.filter(isRecent),
		players: rows.players.filter(isRecent),
		teams: rows.teams.filter(isRecent),
	});
	if (!recordOf) throw new RangeError("Values need a season");
	const read = new Map<string, RecentHonours>();
	return (player) => {
		const before = read.get(player);
		if (before) return before;
		const { won } = recordOf(player);
		const titles = won.titles.filter(isRecent);
		const awards = won.awards.filter(isRecent);
		const league = titles.filter(({ event }) => event === "league").length;
		const count = (kind: (typeof awards)[number]["award"]) =>
			awards.filter(({ award }) => award === kind).length;
		const recent = {
			titles: { league, international: titles.length - league },
			awards: { leagueMvp: count("leagueMvp"), allPro1: count("allPro1") },
		};
		read.set(player, recent);
		return recent;
	};
}

/** What `player` won in the last two seasons and the one in play. */
export function recentHonours(
	state: MarketState,
	player: string,
): RecentHonours {
	const { content, recordRows } = state.career;
	const rows = recordRows?.() ?? NO_ROWS;
	const { year } = state.season;
	let last = known.get(content);
	if (last?.rows !== rows || last.year !== year) {
		last = { rows, year, of: readRecent(state, rows) };
		known.set(content, last);
	}
	return last.of(player);
}
