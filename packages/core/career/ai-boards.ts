import { careerFacts, competitionFacts } from "@rift-legends/contracts";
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

/** Only a new verdict for this club can trigger a decision (D7, I6). */
function decision(
	seasons: SeasonResult[],
	last: AiBoard | undefined,
	current: SeasonResult,
): SackingReason | null {
	if (
		last?.current.season === current.season &&
		last.current.objectives.length === current.objectives.length
	)
		return last.reason;
	return current.objectives.length ? sackingReason(seasons) : null;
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
		const previous =
			clubs.sacking && closed && closed.season > since ? closed : undefined;
		const seasons = previous ? [previous, current] : [current];
		const { trust } = boardTrust(seasons);
		const reason =
			clubs.sacking && since < season.year && trust === 0
				? decision(seasons, last, current)
				: null;
		result.set(team, { previous, current, trust, reason });
	}
	return result;
}

/** The AI stint starts when the user leaves, even at a previously AI-led club. */
export function resetTenure(
	managers: Career["managers"],
	team: string,
	year: number,
) {
	return managers.map((manager) =>
		manager.team === team && manager.since < year
			? { ...manager, since: year }
			: manager,
	);
}

/** Rebuild standings and international places up to a season or activation boundary. */
function resultsAt(
	season: BoardSeason,
	year: number,
	facts: readonly Emitted[],
) {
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
	return { ...season, year, stages, qualifications };
}

/** Recover the start year in saves that kept the previous manager tenure. */
function restoredTenures(
	managers: Career["managers"],
	facts: readonly Emitted[],
	year: number,
) {
	for (const row of facts) {
		if (row.type !== "career.offerAccepted") continue;
		const fact = careerFacts.schema.safeParse(row).data;
		if (fact?.type === "career.offerAccepted")
			managers = resetTenure(managers, fact.from, year);
	}
	return managers;
}

/** Only the last closed season and the current one can affect the decision. */
export function restoreAiBoards(
	season: BoardSeason | undefined,
	clubs: Clubs,
	facts: readonly Emitted[],
) {
	let { managers } = clubs;
	if (!season || !facts.length)
		return { managers, aiBoards: reviewAiBoards(season, clubs) };
	const start = facts.findIndex(
		(fact) => fact.type === "season.created" && fact.year === season.year,
	);
	const previous = start < 0 ? facts : facts.slice(0, start);
	const current = start < 0 ? [] : facts.slice(start + 1);
	managers = restoredTenures(managers, previous, season.year - 1);
	managers = restoredTenures(managers, current, season.year);
	const active = { ...clubs, managers };
	const enabled = current.findIndex(
		(fact) => fact.type === "career.sackingEnabled",
	);
	let boards: ReadonlyMap<string, AiBoard> | undefined;
	if (enabled >= 0) {
		// Closed seasons were disabled. Start exactly where enableSacking left the live boards.
		const before = resultsAt(season, season.year, current.slice(0, enabled));
		boards = reviewAiBoards(before, { ...active, sacking: false });
	} else if (
		clubs.sacking &&
		managers.some(({ since }) => since < season.year - 1)
	) {
		boards = reviewAiBoards(
			resultsAt(season, season.year - 1, previous),
			active,
		);
	}
	return { managers, aiBoards: reviewAiBoards(season, active, boards) };
}
