import type { CareerBoard } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import { canSack, ownVerdicts } from "./ai-boards";
import type { Career } from "./career";
import { type Asked, clubObjectives } from "./club-objectives";
import { type BoardSeason, pendingObjectives } from "./objectives";
import {
	boardTrust,
	inDanger,
	missRisk,
	nextMissSacks,
	type SeasonResult,
} from "./sacking";
import { isProtectedYear, seasonInPlay } from "./sacking-state";

// How much a board trusts its manager, as the screens tell it: the user's
// (plan 14 §6, T4) and those of the AI clubs (plan 52, part A).

function viewOf(
	closed: readonly SeasonResult[],
	/** The season in play, with what is still to come. */
	current: SeasonResult,
	/** Whether it has something to tell yet, among the seasons that count. */
	told: boolean,
	isProtected: boolean,
): CareerBoard {
	const { trust, steps } = boardTrust([...closed, current]);
	return {
		trust,
		steps: steps
			.filter(({ season }) => told || season !== current.season)
			.map((step) => ({ ...step, objectives: [...step.objectives] })),
		protected: isProtected,
		inDanger: !isProtected && inDanger(closed, current),
		nextMissSacks: !isProtected && nextMissSacks(closed, current),
	};
}

/** The user's board, from the verdicts so far; none with the sacking off. */
export function userBoardView(career: Career): CareerBoard | undefined {
	if (!career.sacking) return undefined;
	return viewOf(
		career.history,
		seasonInPlay(career),
		career.verdicts.length > 0,
		isProtectedYear(career),
	);
}

/** What missing an objective can bring the user: no more where none sacks. */
export const userMissRisk = (career: Career) =>
	career.sacking && !isProtectedYear(career)
		? missRisk(career.history, seasonInPlay(career))
		: "counts";

/** The board of the AI club `team`; none without a manager or the sacking. */
export function aiBoardView(
	career: Pick<Career, "managers" | "aiBoards" | "sacking" | keyof Asked>,
	season: BoardSeason,
	team: string,
): CareerBoard | undefined {
	const manager = career.managers.find((other) => other.team === team);
	const board = career.aiBoards.get(team);
	if (!career.sacking || !manager || !board) return undefined;
	const { previous, current } = board;
	const { objectives } = clubObjectives(season, career)(team);
	const own = ownVerdicts(board);
	return viewOf(
		previous ? [previous] : [],
		{
			...own,
			pending: pendingObjectives(
				season,
				team,
				objectives,
				current.objectives.map(({ id }) => id),
			).length,
		},
		own.objectives.length > 0,
		!canSack(manager.since, season.year),
	);
}

/**
 * The clubs whose next bad season sacks their manager, for the preseason's
 * offers (plan 52, D1).
 */
export const impatientClubs = (
	career: Parameters<typeof aiBoardView>[0],
	season: BoardSeason,
): ReadonlySet<string> =>
	new Set(
		[...career.aiBoards.keys()].filter(
			(team) => aiBoardView(career, season, team)?.inDanger,
		),
	);

/**
 * `career.managerInDanger` for each AI club whose manager is in danger in
 * `after` and was not in `before`: only the change is news (plan 22, N1).
 */
export function newlyInDanger(before: Career, after: Career): Emitted[] {
	const inDangerIn = ({ season: { season }, ...career }: Career) =>
		career.managers.flatMap(({ id, team }) => {
			const board = season && team ? aiBoardView(career, season, team) : null;
			if (!board?.inDanger) return [];
			const { trust, nextMissSacks } = board;
			return [{ team, manager: id, trust, nextMissSacks }];
		});
	const known = new Set(
		inDangerIn(before).map(({ manager, team }) => `${manager} ${team}`),
	);
	return inDangerIn(after)
		.filter(({ manager, team }) => !known.has(`${manager} ${team}`))
		.map((club) => ({ type: "career.managerInDanger", ...club }));
}
