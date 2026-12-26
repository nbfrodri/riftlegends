import {
	type CareerFinances,
	type FinanceFact,
	financeFacts,
	type Money,
	type PreviousSeason,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { clubBudget } from "../finance/budget";
import { type ClubFinances, inForce } from "../finance/limits";
import { answerRequest, requestedAmount } from "../finance/request";
import {
	adjustmentsOf,
	foldFinances,
	grantedTo,
	openFinances,
	type SeasonFinances,
	unspentOf,
} from "../finance/season-finances";
import { clamp, idiv, max, min } from "../math/int";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import type { movedFans } from "./club-fans";
import {
	type Asked,
	clubObjectives,
	objectiveChangesOf,
} from "./club-objectives";
import { clubFinances, roomOf, seasonWages } from "./market-budget";
import {
	type BoardSeason,
	boardObjectives,
	resolveObjectives,
} from "./objectives";
import { standingOf } from "./offer-flow";
import {
	clubStanding,
	placementScore,
	REPUTATION_MAX,
	type SeasonInput,
	startClub,
} from "./reputation";
import { closedSeason } from "./restored-boards";
import { boardTrust } from "./sacking";
import { dayOf } from "./waiting";

// The money of a career (plan 30, #1612). In each preseason the board of every
// club, the user's and the AI's, sets its two limits with the same rule; then
// the user may ask theirs for more, once.

/**
 * What the budgets of a season read of the time before it, with its money:
 * `null` when nobody set a budget then.
 */
interface Before extends Asked {
	/** The season that closed, `null` before the first. */
	readonly closed: BoardSeason | null;
	/** The last season of the content, which stands in for it. */
	readonly content: PreviousSeason | undefined;
	/** The fans it moved, if any: a club's own are its seed's until then. */
	readonly fans?: ReturnType<typeof movedFans> | null;
}

/** What the budgets read of the season they are for: nothing played yet. */
interface OpeningSeason extends Pick<BoardSeason, "year" | "formats"> {
	readonly graph: Pick<BoardSeason["graph"], "teams">;
}

type Budgets = Omit<
	Extract<FinanceFact, { type: "finance.budgetSet" }>,
	"type" | "position"
>;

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
 * The club's own reputation, which its sponsors read (B1): where its `fans`
 * are between those the last and the first of its league open with, or its
 * seed until they move (D1).
 */
function clubReputation(
	teams: SeasonInput["teams"],
	{ bySeed }: ReturnType<typeof leagueFinances>,
	team: string,
	fans: Money | undefined,
) {
	const start = startClub(teams, team);
	if (!start) throw new RangeError(`${team} plays in no league`);
	if (fans === undefined)
		return clubStanding(placementScore(start), start.level);
	const first = bySeed[0]?.fans ?? 0;
	const last = bySeed.at(-1)?.fans ?? 0;
	const score = idiv((fans - last) * REPUTATION_MAX, max(1, first - last));
	return clubStanding(clamp(score, 0, REPUTATION_MAX), start.level);
}

/**
 * What the board of each club sets for `season`. The objectives are the
 * club's, so a new manager also starts from what the last one missed.
 */
function seasonBudgets(season: OpeningSeason, before: Before): Budgets {
	const { closed, finances } = before;
	const teams = [...season.graph.teams.values()];
	const seeds = { competitions: season.formats, teams };
	const closedObjectives = closed && clubObjectives(closed, before);
	const clubs = teams.map(({ id: team, competition }) => {
		const league = leagueFinances(competition);
		const { amount, fans } = before.fans?.get(team) ?? {};
		return {
			team,
			...(fans && { fans }),
			...clubBudget({
				league,
				// An older content copy can hold more teams than its league has now.
				leagueRank: min(
					boardObjectives(seeds, team).leagueRank,
					league.bySeed.length,
				),
				...(amount !== undefined && { fans: amount }),
				reputation: clubReputation(teams, league, team, amount),
				results: winsOf(before, team),
				verdicts:
					closed && closedObjectives
						? resolveObjectives(
								closed,
								team,
								closedObjectives(team).objectives,
								[],
							)
						: [],
				unspent: finances ? unspentOf(finances, team) : 0,
			}),
		};
	});
	const adjusted = (finances?.adjustments ?? [])
		.filter((due) => due.season === season.year)
		.map(({ season: _, ...due }) => due);
	return {
		season: season.year,
		clubs,
		...(adjusted.length && { adjusted }),
	};
}

/**
 * What the sponsors of a club pay in `season` for its `fans`, or for those of
 * its seed: that of last year is kept nowhere (#2018).
 */
export function sponsorshipOf(
	{ graph }: Pick<OpeningSeason, "graph">,
	team: string,
	leagueRank: number,
	fans?: Money,
) {
	const teams = [...graph.teams.values()];
	const competition = graph.teams.get(team)?.competition ?? "";
	const league = leagueFinances(competition);
	return clubBudget({
		league,
		leagueRank,
		...(fans !== undefined && { fans }),
		reputation: clubReputation(teams, league, team, fans),
		results: null,
		verdicts: [],
		unspent: 0,
	}).income.parts.sponsorship;
}

/** The budgets of a new season, with the fact that tells them. */
export function setBudgets(season: OpeningSeason, before: Before) {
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
				objectiveChanges: objectiveChangesOf(boardFacts),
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

/** The season's money by kind. */
function movedByKind(moves: ClubFinances["moves"]): CareerFinances["moved"] {
	const moved = { sale: 0, transfer: 0, buyout: 0, release: 0 };
	for (const { kind, amount } of moves) moved[kind] += amount;
	return moved;
}

/** The `career.finances` query: the money of the user's club (B2, U1). */
export function financesView({ career }: CareerState): CareerFinances | null {
	const season = career?.season.season;
	if (!career?.finances || !season || career.sacked) return null;
	const { team, finances } = career;
	const budget = finances.clubs.get(team)?.budget;
	const league = season.graph.teams.get(team)?.competition;
	const club = clubFinances({ career, season }, team);
	if (!budget || !club || league === undefined) return null;
	const { income, transferBudget, wageCap } = budget;
	const base = askableBase(career);
	const adjusted = adjustmentsOf(finances, team);
	return {
		season: finances.season,
		team,
		income,
		transferBudget: {
			value: club.transferBudget,
			parts: { ...transferBudget.parts, granted: grantedTo(finances, team) },
		},
		wageCap: { ...wageCap, value: club.wageCap },
		...(adjusted.length && { adjusted }),
		wages: seasonWages(club),
		contracts: inForce(club.contracts, club.season),
		moved: movedByKind(club.moves),
		...roomOf(club, leagueFinances(league)),
		request: finances.request,
		canAsk: base === null ? null : requestedAmount(base),
	};
}
