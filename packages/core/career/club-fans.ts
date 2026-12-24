import type { ClubFans, Money } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { yearlyFans } from "../finance/fans";
import type { SeasonFinances } from "../finance/season-finances";
import { type Fixed, fromInt } from "../math/fixed";
import { type Honour, honourPoints } from "../players/popularity";
import type { BoardSeason } from "./objectives";
import { seasonInput } from "./offer-flow";
import { honourEvent } from "./player-record";
import { climb } from "./prestige";
import { hasFinal } from "./projection-season";
import { seasonRecord } from "./reputation";

// What moves the fans of every club in a preseason (plan 30, fans and
// prestige; #2014): the places and the titles of the season that closed. The
// same for the user's club and the AI's.

interface MovedFans {
	/** What they bring in from now on, in dollars. */
	readonly amount: Money;
	readonly fans: ClubFans;
}

type Finished = ReturnType<typeof seasonInput>["finished"];

/** Who won each competition of `season` and who lost its final. */
function honoursOf({ formats, graph }: BoardSeason, finished: Finished) {
	const titles: (Honour & { team: string })[] = [];
	const lostFinals: typeof titles = [];
	for (const { id: competition, stages } of formats) {
		const last = stages.at(-1);
		const event = honourEvent(graph, competition);
		if (!last || !event) continue;
		const { standings = [] } =
			finished.find(
				(done) => done.competition === competition && done.stage === last.id,
			) ?? {};
		for (const { team, rank } of standings) {
			if (rank === 1) titles.push({ team, event });
			if (rank === 2 && hasFinal(last)) lostFinals.push({ team, event });
		}
	}
	return (team: string) =>
		honourPoints({
			titles: titles.filter((title) => title.team === team),
			lostFinals: lostFinals.filter((lost) => lost.team === team),
		});
}
/**
 * The fans of each club after the season `closed`, whose money `finances`
 * tells what they were. Only of the leagues that finished and whose places do
 * not all bring in the same (A8). `squads` tells how well known each one is;
 * whoever it leaves out, nobody knows.
 */
export function movedFans(
	closed: BoardSeason,
	finances: SeasonFinances,
	squads: ReadonlyMap<string, Fixed> = new Map(),
): ReadonlyMap<string, MovedFans> {
	const season = seasonInput(closed);
	const honours = honoursOf(closed, season.finished);
	const moved = new Map<string, MovedFans>();
	for (const league of closed.graph.leagues) {
		const tariffs = leagueFinances(league).bySeed.map(({ fans }) => fans);
		if (tariffs[0] === tariffs.at(-1)) continue;
		const rivals = season.teams
			.filter(({ competition }) => competition === league)
			.sort((a, b) => a.rank - b.rank);
		const records = rivals.map(({ id }) => seasonRecord(season, id));
		if (!records.some((record) => record)) continue;
		const clubs = rivals.map(({ id: team }, index) => {
			const budget = finances.clubs.get(team)?.budget;
			return {
				team,
				fans:
					budget?.income.parts.fans ?? tariffs[index] ?? tariffs.at(-1) ?? 0,
				// One that played no stage of its league counts as the last.
				placement: records[index]?.placement ?? rivals.length,
				honours: honours(team),
				squad: squads.get(team) ?? fromInt(0),
				seed: index + 1,
				previousPlace: budget?.fans?.place ?? index + 1,
			};
		});
		const after = new Map(
			yearlyFans(tariffs, clubs).map((club) => [club.team, club]),
		);
		const places = climb(
			[...clubs]
				.sort((a, b) => a.previousPlace - b.previousPlace)
				.map(({ team, fans, seed }) => ({
					team,
					seed,
					fans: after.get(team)?.fans ?? fans,
				})),
		);
		for (const { team, previousPlace } of clubs) {
			const own = after.get(team);
			if (!own) continue;
			const { fans: amount, parts } = own;
			const place = places.indexOf(team) + 1;
			moved.set(team, { amount, fans: { place, previousPlace, parts } });
		}
	}
	return moved;
}
