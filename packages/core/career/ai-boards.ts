import { competitionFacts } from "@rift-legends/contracts";
import { stageKey } from "../competition/stage-model";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import {
	type BoardSeason,
	type BoardStage,
	boardObjectives,
	resolveObjectives,
} from "./objectives";
import {
	boardTrust,
	type SackingReason,
	type SeasonResult,
	sackingReason,
} from "./sacking";

type Clubs = Pick<Career, "team" | "managers" | "sacking">;

/** A decision for #1604. No manager changes or extra facts here. */
export interface AiBoard {
	readonly previous: SeasonResult | undefined;
	readonly current: SeasonResult;
	readonly trust: number;
	readonly reason: SackingReason | null;
}

/** The team's objectives stay with the club. Only its manager's stint counts for trust. */
export function reviewAiBoards(
	season: BoardSeason | undefined,
	clubs: Clubs,
	boards: ReadonlyMap<string, AiBoard> = new Map(),
): ReadonlyMap<string, AiBoard> {
	const result = new Map<string, AiBoard>();
	if (!season) return result;
	const content = {
		competitions: season.formats,
		teams: [...season.graph.teams.values()],
	};
	const arrivals = new Map(
		clubs.managers.map(({ team, since }) => [team, since]),
	);
	for (const { id: team } of content.teams) {
		if (team === clubs.team) continue;
		const { objectives } = boardObjectives(content, team);
		const verdicts = resolveObjectives(season, team, objectives, []);
		const current = {
			season: season.year,
			objectives: verdicts.map(({ objective, met }) => ({
				id: objective,
				met,
			})),
		};
		const since = arrivals.get(team) ?? season.year;
		const last = boards.get(team);
		const closed =
			last?.current.season === season.year ? last.previous : last?.current;
		// The first season at a club is forgiven, just as in closedResult (D10).
		const previous = closed && closed.season > since ? closed : undefined;
		const seasons = previous ? [previous, current] : [current];
		const { trust } = boardTrust(seasons);
		const reason =
			clubs.sacking && since < season.year && verdicts.length && trust === 0
				? sackingReason(seasons)
				: null;
		result.set(team, { previous, current, trust, reason });
	}
	return result;
}

/**
 * nextSeason keeps the same teams and formats. Only the previous standings and
 * international places need rebuilding from the file's competition facts.
 */
export function restoreAiBoards(
	season: BoardSeason | undefined,
	clubs: Clubs,
	facts: readonly unknown[],
) {
	if (
		!season ||
		!facts.length ||
		!clubs.managers.some(({ since }) => since < season.year - 1)
	)
		return reviewAiBoards(season, clubs);
	const stages = new Map<string, BoardStage>();
	const qualifications = new Map<string, Emitted>();
	for (const row of facts) {
		const fact = competitionFacts.schema.safeParse(row).data;
		if (fact?.type === "competition.stageFinished") {
			stages.set(stageKey(fact), {
				done: true,
				standings: { rows: fact.standings },
			});
		} else if (fact?.type === "competition.qualified") {
			qualifications.set(String(fact.position), fact);
		}
	}
	const closed = { ...season, year: season.year - 1, stages, qualifications };
	return reviewAiBoards(season, clubs, reviewAiBoards(closed, clubs));
}
