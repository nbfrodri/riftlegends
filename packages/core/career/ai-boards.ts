import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { type Asked, clubObjectives } from "./club-objectives";
import {
	type BoardObjectives,
	type BoardSeason,
	pendingObjectives,
	resolveObjectives,
} from "./objectives";
import {
	boardTrust,
	type SackingReason,
	type SeasonResult,
	sackingReason,
	TRUST_MAX,
} from "./sacking";
import { judged } from "./verdict-grade";

export type BoardClubs = Pick<
	Career,
	"team" | "sacked" | "managers" | "sacking" | keyof Asked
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
	{ current, pending }: ReturnType<typeof resultOf>,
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
	const played = { ...own, pending };
	const seasons = previous ? [previous, played] : [played];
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

/** The club's verdicts so far this season, and how many are still to come. */
function resultOf(
	season: BoardSeason,
	{ objectives }: BoardObjectives,
	team: string,
) {
	const verdicts = resolveObjectives(season, team, objectives, []);
	return {
		current: {
			season: season.year,
			objectives: judged(season, objectives, verdicts),
		},
		pending: pendingObjectives(
			season,
			team,
			objectives,
			verdicts.map(({ objective }) => objective),
		).length,
	};
}

/** The board of a manager who takes `team` now: full trust (plan 52, §4.5). */
export function startBoard(
	season: BoardSeason,
	team: string,
	asked: Asked,
): AiBoard {
	const objectives = clubObjectives(season, asked)(team);
	const { current } = resultOf(season, objectives, team);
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
	const objectivesOf = clubObjectives(season, clubs);
	const arrivals = new Map(
		clubs.managers.map(({ team, since }) => [team, since]),
	);
	for (const team of season.graph.teams.keys()) {
		if (team === clubs.team && !clubs.sacked) continue;
		const played = resultOf(season, objectivesOf(team), team);
		result.set(
			team,
			reviewClub(played, clubs.sacking, arrivals.get(team), boards.get(team)),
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
		if (!season || !board?.reason) return manager;
		if (last && sameVerdicts(last, board.current)) return manager;
		vacancies.push(team);
		const objectives = clubObjectives(season, career)(team);
		aiBoards.set(team, {
			...reviewClub(resultOf(season, objectives, team), career.sacking),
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
