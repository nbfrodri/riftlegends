import {
	computeStandings,
	type SeriesResult,
	type Standings,
	type StandingsInput,
} from "./standings";
import { orderTies, type TiebreakContext, winnerOf } from "./tiebreak";

interface CrossGroupInput
	extends Omit<StandingsInput, "teams" | "results" | "cuts" | "kept"> {
	readonly groups: readonly [readonly string[], readonly string[]];
	readonly results: readonly (SeriesResult & {
		readonly groupPoints: number;
	})[];
	readonly cuts: Readonly<Record<"winner" | "loser", readonly number[]>>;
	/** The tables already shown: their draws, also of the winning group, stay. */
	readonly kept?: GroupTables | undefined;
}

interface GroupTable extends Standings {
	readonly points: number;
}

export type GroupTables = Readonly<Record<"winner" | "loser", GroupTable>>;

/** Draws the winning group of equal points, unless `kept` already shows it. */
function drawLeft(
	context: Pick<TiebreakContext, "rootSeed" | "scope">,
	left: ReadonlySet<string>,
	kept: GroupTables | undefined,
): boolean {
	if (kept) return kept.winner.rows.some(({ team }) => left.has(team));
	const { order } = orderTies(["left", "right"], {
		...context,
		cuts: [],
		criteria: ["draw"],
		results: [],
		tiebreakerResults: [],
	});
	return order[0] === "left";
}

/** Group points select the winning group. Team records use unweighted series wins. */
export function computeGroupStandings(input: CrossGroupInput): GroupTables {
	const {
		groups: [left, right],
		cuts,
		kept,
		results,
		tiebreakerResults = [],
		...context
	} = input;
	const leftTeams = new Set(left);
	const rightTeams = new Set(right);
	let leftPoints = 0;
	let rightPoints = 0;
	for (const series of results) {
		if (
			!(leftTeams.has(series.a) && rightTeams.has(series.b)) &&
			!(rightTeams.has(series.a) && leftTeams.has(series.b))
		)
			throw new RangeError("Expected a series across the two groups");
		if (!Number.isSafeInteger(series.groupPoints) || series.groupPoints < 1)
			throw new RangeError("Expected positive group points");
		if (leftTeams.has(winnerOf(series))) leftPoints += series.groupPoints;
		else rightPoints += series.groupPoints;
	}
	// The available Cup rules only specify the group points.
	const leftWins =
		leftPoints === rightPoints
			? drawLeft(context, leftTeams, kept)
			: leftPoints > rightPoints;
	const table = (
		teams: readonly string[],
		opponents: readonly string[],
		points: number,
		group: "winner" | "loser",
	) => ({
		points,
		...computeStandings({
			...context,
			results,
			teams,
			opponents,
			cuts: cuts[group],
			kept: kept?.[group].rows,
			tiebreakerResults: tiebreakerResults.filter(
				({ a, b }) => teams.includes(a) && teams.includes(b),
			),
		}),
	});
	return {
		winner: leftWins
			? table(left, right, leftPoints, "winner")
			: table(right, left, rightPoints, "winner"),
		loser: leftWins
			? table(right, left, rightPoints, "loser")
			: table(left, right, leftPoints, "loser"),
	};
}
