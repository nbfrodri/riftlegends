import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import {
	type BoardSeason,
	boardObjectives,
	resolveObjectives,
} from "./objectives";
import { prestigeContent } from "./prestige";
import {
	boardTrust,
	type SackingReason,
	type SeasonResult,
	sackingReason,
	TRUST_MAX,
} from "./sacking";

export type BoardClubs = Pick<
	Career,
	"team" | "sacked" | "managers" | "sacking" | "finances"
>;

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

/** A board cannot sack in the manager's first season with it (D10). */
export const canSack = (since: number, season: number) => since < season;

/** The verdicts of the season that its manager answers for. */
export const ownVerdicts = ({
	current,
	inherited,
}: Pick<AiBoard, "current" | "inherited">): SeasonResult => ({
	...current,
	objectives: current.objectives.filter(({ id }) => !inherited?.includes(id)),
});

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
	const eligible =
		sacking && since !== undefined && canSack(since, current.season);
	const previous =
		eligible && closed && closed.season > since ? closed : undefined;
	const inherited =
		since === current.season && last?.current.season === since
			? last.inherited
			: undefined;
	const own = ownVerdicts({ current, ...(inherited && { inherited }) });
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
export function startBoard(
	season: BoardSeason,
	team: string,
	finances: Career["finances"],
): AiBoard {
	const current = resultOf(season, prestigeContent(season, finances), team);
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
	clubs: BoardClubs,
	boards: ReadonlyMap<string, AiBoard> = new Map(),
) {
	const result = new Map<string, AiBoard>();
	if (!season) return result;
	const content = prestigeContent(season, clubs.finances);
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
