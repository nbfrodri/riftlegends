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
	TRUST_MAX,
} from "./sacking";

type Clubs = Pick<Career, "team" | "sacked" | "managers" | "sacking">;

/** The club's verdicts and the decision for its current manager, if any. */
export interface AiBoard {
	readonly previous: SeasonResult | undefined;
	readonly current: SeasonResult;
	readonly trust: number;
	readonly reason: SackingReason | null;
	/** The manager a vacant club has just sacked, which it does not rehire. */
	readonly dismissed?: string;
	/** The season's verdicts from before its manager, which take no trust. */
	readonly inherited?: readonly string[];
}

const sameVerdicts = (last: AiBoard, current: SeasonResult) =>
	last.current.season === current.season &&
	last.current.objectives.length === current.objectives.length;

/** Only a new verdict for this club can trigger a decision (D7, I6). */
function decision(
	seasons: SeasonResult[],
	last: AiBoard | undefined,
	current: SeasonResult,
): SackingReason | null {
	if (last && sameVerdicts(last, current)) return last.reason;
	return current.objectives.length ? sackingReason(seasons) : null;
}

/** A vacant club keeps its results but has no manager's history or decision. */
function reviewClub(
	current: SeasonResult,
	sacking: boolean,
	since?: number,
	last?: AiBoard,
): AiBoard {
	const closed =
		last?.current.season === current.season ? last.previous : last?.current;
	// The first season at a club is forgiven, just as in closedResult (D10).
	const eligible = sacking && since !== undefined && since < current.season;
	const previous =
		eligible && closed && closed.season > since ? closed : undefined;
	const inherited =
		since === current.season && last?.current.season === since
			? last.inherited
			: undefined;
	const own = {
		...current,
		objectives: current.objectives.filter(({ id }) => !inherited?.includes(id)),
	};
	const seasons = previous ? [previous, own] : [own];
	const { trust } = boardTrust(seasons);
	const reason =
		eligible && trust === 0 ? decision(seasons, last, current) : null;
	const dismissed = since === undefined ? last?.dismissed : undefined;
	return {
		previous,
		current,
		trust,
		reason,
		...(dismissed && { dismissed }),
		...(inherited && { inherited }),
	};
}

type Content = Parameters<typeof boardObjectives>[0];

const contentOf = (season: BoardSeason): Content => ({
	competitions: season.formats,
	teams: [...season.graph.teams.values()],
});

/** The verdicts of the club's objectives so far this season. */
function resultOf(season: BoardSeason, content: Content, team: string) {
	const { objectives } = boardObjectives(content, team);
	return {
		season: season.year,
		objectives: resolveObjectives(season, team, objectives, []).map(
			({ objective, met }) => ({ id: objective, met }),
		),
	};
}

/** The board of a manager who takes `team` now: full trust (plan 52, §4.5). */
export function startBoard(season: BoardSeason, team: string): AiBoard {
	const current = resultOf(season, contentOf(season), team);
	const inherited = current.objectives.map(({ id }) => id);
	return {
		previous: undefined,
		current,
		trust: TRUST_MAX,
		reason: null,
		...(inherited.length && { inherited }),
	};
}

/** The team's objectives stay with the club. Only its manager's stint counts for trust. */
export function reviewAiBoards(
	season: BoardSeason | undefined,
	clubs: Clubs,
	boards: ReadonlyMap<string, AiBoard> = new Map(),
) {
	const result = new Map<string, AiBoard>();
	if (!season) return result;
	const content = contentOf(season);
	const arrivals = new Map(
		clubs.managers.map(({ team, since }) => [team, since]),
	);
	for (const { id: team } of content.teams) {
		if (team === clubs.team && !clubs.sacked) continue;
		const current = resultOf(season, content, team);
		result.set(
			team,
			reviewClub(current, clubs.sacking, arrivals.get(team), boards.get(team)),
		);
	}
	return result;
}

/** A restored verdict or another league's result cannot open an old vacancy. */
export function applyAiVerdicts(
	career: Career,
	season: BoardSeason | undefined,
) {
	const aiBoards = reviewAiBoards(season, career, career.aiBoards);
	const vacancies: string[] = [];
	const facts: Emitted[] = [];
	const managers = career.managers.map((manager) => {
		const { team, id } = manager;
		if (team === null) return manager;
		const board = aiBoards.get(team);
		const last = career.aiBoards.get(team);
		if (!board?.reason || (last && sameVerdicts(last, board.current)))
			return manager;
		vacancies.push(team);
		aiBoards.set(team, {
			...reviewClub(board.current, career.sacking),
			dismissed: id,
		});
		facts.push(
			{ type: "career.managerLeft", team, manager: id, reason: "sacked" },
			{ type: "career.vacancyOpened", team },
		);
		return { ...manager, team: null };
	});
	return { managers, aiBoards, vacancies, facts };
}

/** The AI stint starts when the user leaves, even at a previously AI-led club. */
function resetTenure(managers: Career["managers"], team: string, year: number) {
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

/**
 * Recover the start year in saves that kept the previous manager tenure. A user
 * without a club when the season opened left theirs in an earlier one, and the
 * manager hired then keeps its tenure (#1102).
 */
function restoredTenures(
	managers: Career["managers"],
	facts: readonly Emitted[],
	year: number,
) {
	let clubless = false;
	for (const row of facts) {
		if (row.type === "season.created") clubless = row.humanTeam === undefined;
		if (row.type !== "career.offerAccepted") continue;
		const fact = careerFacts.schema.safeParse(row).data;
		if (fact?.type === "career.offerAccepted" && !clubless)
			managers = resetTenure(managers, fact.from, year);
		clubless = false;
	}
	return managers;
}

/** Who each club still vacant sacked: the save does not keep it (D1). */
function restoreDismissals(
	aiBoards: Map<string, AiBoard>,
	managers: Career["managers"],
	facts: readonly Emitted[],
) {
	const managed = new Set(managers.map(({ team }) => team));
	for (const row of facts) {
		if (row.type !== "career.managerLeft" || row.reason !== "sacked") continue;
		const fact = careerFacts.schema.safeParse(row).data;
		if (fact?.type !== "career.managerLeft" || !fact.team) continue;
		const board = aiBoards.get(fact.team);
		if (board && !managed.has(fact.team))
			aiBoards.set(fact.team, { ...board, dismissed: fact.manager });
	}
	return aiBoards;
}

/**
 * The boards as they were when their managers took over this season (D1). In
 * saves from before #1761, without hirings, that was when the user left.
 */
function restoreStarts(
	season: BoardSeason,
	managers: Career["managers"],
	current: readonly Emitted[],
	boards: ReadonlyMap<string, AiBoard> | undefined,
) {
	const started = new Map(boards);
	const start = (team: string, n: number) => {
		const before = resultsAt(season, season.year, current.slice(0, n));
		started.set(team, startBoard(before, team));
	};
	const facts = current.map((row) => careerFacts.schema.safeParse(row).data);
	facts.forEach((fact, n) => {
		if (fact?.type !== "career.offerAccepted") return;
		const manager = managers.find(({ team }) => team === fact.from);
		if (manager?.since === season.year) start(fact.from, n);
	});
	// A hiring says who holds the club, whenever the user moved.
	facts.forEach((fact, n) => {
		if (fact?.type === "career.managerHired") start(fact.team, n);
	});
	return started;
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
	const current = start < 0 ? [] : facts.slice(start);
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
	const aiBoards = reviewAiBoards(
		season,
		active,
		restoreStarts(season, managers, current, boards),
	);
	return { managers, aiBoards: restoreDismissals(aiBoards, managers, facts) };
}
