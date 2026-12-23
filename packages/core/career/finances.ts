import {
	type CareerFinances,
	type FinanceFact,
	financeFacts,
	type PreviousSeason,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { clubBudget } from "../finance/budget";
import { wagesOf } from "../finance/limits";
import { answerRequest, requestedAmount } from "../finance/request";
import {
	foldFinances,
	grantedTo,
	openFinances,
	type SeasonFinances,
	unspentOf,
} from "../finance/season-finances";
import { min } from "../math/int";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { clubContracts } from "./contracts";
import {
	type BoardSeason,
	boardObjectives,
	resolveObjectives,
} from "./objectives";
import { seasonInput, standingOf } from "./offer-flow";
import {
	reputation,
	type SeasonInput,
	seasonRecord,
	startClub,
} from "./reputation";
import { closedSeason } from "./restored-boards";
import { boardTrust } from "./sacking";
import { dayOf } from "./waiting";

// The money of a career (plan 30, #1612). In each preseason the board of every
// club, the user's and the AI's, sets its two limits with the same rule; then
// the user may ask theirs for more, once.

/** What the budgets of a season read of the time before it. */
interface Before {
	/** The season that closed, `null` before the first. */
	readonly closed: BoardSeason | null;
	/** The last season of the content, which stands in for it. */
	readonly content: PreviousSeason | undefined;
	/** Its money, `null` when nobody set a budget then. */
	readonly finances: SeasonFinances | null;
}

type Budgets = Omit<
	Extract<FinanceFact, { type: "finance.budgetSet" }>,
	"type" | "position"
>;

const contentOf = (season: BoardSeason) => ({
	competitions: season.formats,
	teams: [...season.graph.teams.values()],
});

/** Games won in every official competition, or `null` without results. */
function winsOf({ closed, content }: Before, team: string) {
	const rows = closed
		? [...closed.stages.values()].flatMap(({ standings }) =>
				standings.rows
					.filter((row) => row.team === team)
					.map(({ gameWins }) => gameWins),
			)
		: (content?.teams ?? [])
				.filter((row) => row.team === team)
				.map(({ wins }) => wins);
	return rows.length
		? { wins: rows.reduce((sum, wins) => sum + wins, 0) }
		: null;
}

/**
 * The club's own reputation, whoever manages it: the last season's or, in the
 * first one, its seed's. The board's sponsors read it (B1).
 */
function clubReputation(
	teams: SeasonInput["teams"],
	closed: SeasonInput | null,
	team: string,
) {
	const start = startClub(teams, team);
	if (!start) throw new RangeError(`${team} plays in no league`);
	const record = closed && seasonRecord(closed, team);
	return reputation({ seasons: record ? [record] : [], start }).value;
}

/**
 * What the board of each club sets for `season`. The objectives are the
 * club's, so a new manager also starts from what the last one missed.
 */
function seasonBudgets(season: BoardSeason, before: Before): Budgets {
	const { closed, finances } = before;
	const content = contentOf(season);
	const closedContent = closed && contentOf(closed);
	const results = closed && seasonInput(closed);
	const clubs = content.teams.map(({ id: team, competition }) => {
		const league = leagueFinances(competition);
		return {
			team,
			...clubBudget({
				league,
				// An older content copy can hold more teams than its league has now.
				leagueRank: min(
					boardObjectives(content, team).leagueRank,
					league.bySeed.length,
				),
				reputation: clubReputation(content.teams, results, team),
				results: winsOf(before, team),
				verdicts:
					closed && closedContent
						? resolveObjectives(
								closed,
								team,
								boardObjectives(closedContent, team).objectives,
								[],
							)
						: [],
				unspent: finances ? unspentOf(finances, team) : 0,
			}),
		};
	});
	return { season: season.year, clubs };
}

/** The budgets of a new season, with the fact that tells them. */
export function setBudgets(season: BoardSeason, before: Before) {
	const budgets = seasonBudgets(season, before);
	return {
		finances: openFinances(budgets),
		facts: [{ type: "finance.budgetSet", ...budgets }],
	};
}

/**
 * The money of a career read back, from the `finance.*` facts of its season
 * in play. One saved before the budgets has no `finance.budgetSet` yet: they
 * are worked out again each time, always the same, from the season that
 * closed, whose results `boardFacts` tell.
 */
export function restoreFinances(
	season: BoardSeason | undefined,
	content: PreviousSeason | undefined,
	facts: readonly Emitted[],
	boardFacts: readonly Emitted[],
): SeasonFinances | null {
	if (!season) return null;
	const told = facts.map((fact) => financeFacts.schema.parse(fact));
	const set = told.some(({ type }) => type === "finance.budgetSet");
	const opened = set
		? null
		: setBudgets(season, {
				closed: closedSeason(season, boardFacts),
				content,
				finances: null,
			}).finances;
	return foldFinances(opened, told);
}

/**
 * The trust the request reads: the one the board shows. With the sacking off
 * it shows none and forgives every season, so here they count as played (A2).
 */
function requestTrust({ sacking, history }: Career) {
	const seasons = sacking
		? history
		: history.map(({ season, objectives }) => ({ season, objectives }));
	return boardTrust(seasons).trust;
}

/** The club's yearly transfer budget while the user can ask for more (A1). */
function askableBase({ team, finances, season, sacked, ended }: Career) {
	const preseason = season.season && dayOf(season) < 0;
	if (!preseason || sacked || ended || !finances || finances.request)
		return null;
	return finances.clubs.get(team)?.budget.transferBudget.parts.base ?? null;
}

/**
 * The `finance.askMore` command (A1): the board answers from the manager's
 * reputation and its trust. Turned down, nothing else changes (P3).
 */
export function askMore(state: CareerState): Outcome<CareerState> {
	const { career } = state;
	const season = career?.season.season;
	const base = career ? askableBase(career) : null;
	if (!career?.finances || !season || base === null)
		return reject("wrong-action");
	const request = {
		team: career.team,
		...answerRequest({
			base,
			reputation: standingOf(career, season).value,
			trust: requestTrust(career),
		}),
	};
	return {
		ok: true,
		state: {
			...state,
			career: { ...career, finances: { ...career.finances, request } },
		},
		facts: [{ type: "finance.requestResolved", ...request }],
	};
}

/** What the user's club pays this season, players and staff (plan 30, H2). */
function seasonWages(career: Career, season: number): CareerFinances["wages"] {
	const contracts = clubContracts(career, career.team);
	const of = (kind: "player" | "staff") =>
		wagesOf(
			contracts.filter((contract) => kind in contract),
			season,
		);
	const parts = { players: of("player"), staff: of("staff") };
	return { value: parts.players + parts.staff, parts };
}

/** The `career.finances` query: the two limits of the user's club (B2). */
export function financesView({ career }: CareerState): CareerFinances | null {
	const club = career?.finances?.clubs.get(career.team);
	if (!career?.finances || !club || career.sacked) return null;
	const { team, finances } = career;
	const { income, transferBudget, wageCap } = club.budget;
	const granted = grantedTo(finances, team);
	const base = askableBase(career);
	return {
		season: finances.season,
		team,
		income,
		transferBudget: {
			value: transferBudget.value + granted,
			parts: { ...transferBudget.parts, granted },
		},
		wageCap,
		wages: seasonWages(career, finances.season),
		request: finances.request,
		canAsk: base === null ? null : requestedAmount(base),
	};
}
