import { careerFacts, competitionFacts } from "@rift-legends/contracts";
import { stageKey } from "../competition/stage-model";
import type { Emitted } from "../server/dispatcher";
import {
	type AiBoard,
	type BoardClubs,
	reviewAiBoards,
	startBoard,
} from "./ai-boards";
import type { Career } from "./career";
import type { Asked } from "./club-objectives";
import type { BoardSeason, BoardStage } from "./objectives";

// The AI boards of a career read back: the save does not keep them, so they
// are rebuilt from the facts of the last closed season and the current one.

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

/** Where the facts of the season `year` start, or -1 without them. */
const seasonStart = (facts: readonly Emitted[], year: number) =>
	facts.findIndex(
		(fact) => fact.type === "season.created" && fact.year === year,
	);

/** The season before `season` as the facts tell it, `null` if they do not. */
export function closedSeason(season: BoardSeason, facts: readonly Emitted[]) {
	const start = seasonStart(facts, season.year);
	return start > 0
		? resultsAt(season, season.year - 1, facts.slice(0, start))
		: null;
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
	asked: Asked,
) {
	const started = new Map(boards);
	const start = (team: string, n: number) => {
		const before = resultsAt(season, season.year, current.slice(0, n));
		started.set(team, startBoard(before, team, asked));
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
	clubs: BoardClubs,
	facts: readonly Emitted[],
) {
	let { managers } = clubs;
	// The first season only brings its decisions back, which `clubs` has.
	if (!season || !facts.some(({ type }) => type !== "career.objectiveChanged"))
		return { managers, aiBoards: reviewAiBoards(season, clubs) };
	const start = seasonStart(facts, season.year);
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
		restoreStarts(season, managers, current, boards, clubs),
	);
	return { managers, aiBoards: restoreDismissals(aiBoards, managers, facts) };
}
