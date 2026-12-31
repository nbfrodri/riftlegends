import { competitionCommands } from "@rift-legends/contracts";
import { createSeason, type RunningSeason } from "../competition/handlers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import type { Outcome } from "../server/dispatcher";
import { acclaimedPlayers } from "./acclaimed";
import { reviewAiBoards } from "./ai-boards";
import { impatientClubs, newlyInDanger } from "./board-view";
import { type Career, type CareerState, seasonOf } from "./career";
import { movedFans } from "./club-fans";
import { clubObjectives } from "./club-objectives";
import { hearInPreseason } from "./club-requests";
import { settleContracts } from "./contract-end";
import { openSeasonDilemmas } from "./dilemmas/cycle";
import { setBudgets } from "./finances";
import { closeManagerSeasons } from "./managers";
import { expireOffers } from "./market-deals";
import { preseasonDraw, withClosedSeason } from "./offer-flow";
import { offersToAnswer, receivedFact } from "./offers";
import { developSquads } from "./player-years";
import { askInPreseason, closeRequests } from "./requests";
import type { SeasonResult } from "./sacking";
import { currentSeason } from "./sacking-state";
import { openOffseason } from "./season-days";
import { squadPopularity } from "./squad-popularity";
import { developStaff, withStaffYears } from "./staff-years";
import { handOver, retireIdle } from "./succession";
import { dayOf } from "./waiting";

// The preseason (plan 14, P3; #1429): after the final stop, the career opens
// the next year with the formats and teams of the season it closes. The
// contracts that end are settled here (plan 17), and the user signs in the
// preseason before the free agents choose. Its players are a year older before
// anything reads their level (plan 16, §5).

const damaged = {
	ok: false as const,
	error: { code: "career-damaged" as const, params: {} },
};

const wrongAction = {
	ok: false as const,
	error: { code: "wrong-action" as const, params: {} },
};

/** Every stage of the season has its outcome: the final stop (A4). */
const finished = (season: RunningSeason) =>
	season.outcomes.size === season.graph.nodes.size;

/**
 * The closed season `year` as the board's history keeps it. The board could
 * not sack in the first season of the career or of the club, nor with the
 * option off (D10), so it never counts towards the trust (#1159). It is kept
 * even without verdicts, as when the user took the club with every objective
 * decided: the next season is no longer the board's first.
 */
function closedResult(career: Career, year: number): SeasonResult | null {
	const forgiven = career.history.length === 0 || !career.sacking;
	const result =
		currentSeason(career) ??
		(forgiven ? { season: year, objectives: [] } : null);
	return result && forgiven ? { ...result, protected: true } : result;
}

/** What changed with the season and no other fact tells (plan 22, N1). */
const toldInNews = (
	before: Career,
	after: Career,
	rows: ReturnType<NonNullable<CareerState["setup"]["recordRows"]>> | undefined,
) => [
	...(rows ? acclaimedPlayers(after, rows) : []),
	...newlyInDanger(before, after),
];

/** Open the calendar with the squads and chemistry carried into the new year. */
function openYear(career: Career, closed: RunningSeason) {
	const year = closed.year + 1;
	const parsed = competitionCommands.kinds["season.create"].safeParse({
		// The formats and teams the career saved: an update of the app that
		// ships other formats changes no running career (plan 14, P3).
		competitions: closed.formats,
		teams: [...closed.graph.teams.values()],
		year,
		seed: deriveSeed(closed.seed, SCOPES.season, year),
		...(!career.sacked && { humanTeam: career.team }),
	});
	// The host checks them when it reads the career: only a state it did not
	// read gets here, and the career stays as it is.
	if (!parsed.success) return damaged;
	const payload = parsed.data;
	// The user's last series and the last day's log belong to the closed season.
	const { human: _human, dayLog: _dayLog, ...season } = career.season;
	const created = createSeason(season, payload);
	if (!created.ok) return created;
	if (!created.state.season) return damaged;
	// It opens with its first window, in November of the closed year (W7).
	const offseason = openOffseason(created.state.season);
	const aged = developSquads(career, {
		...offseason.season,
		content: closed.content,
	});
	const staff = developStaff(career, closed);
	const { staffDevelopment } = staff;
	const content = withStaffYears(aged.content, staffDevelopment);
	const { pairs } = closed.content;
	const opened = {
		...offseason.season,
		...(pairs && { previousPairs: pairs }),
		...(closed.newPairs && { newPairs: true }),
		content,
	};
	const session = {
		...created.state,
		...seasonOf(career.set, content),
		season: opened,
	};
	return {
		ok: true as const,
		session,
		development: aged.development,
		staffDevelopment,
		facts: [
			...created.facts,
			...offseason.facts,
			...aged.facts,
			...staff.facts,
		],
	};
}

/**
 * The `career.nextSeason` command: only at the final stop. A sacked user
 * answers every offer first (W2); without a club, the new season has no user
 * and no objectives, only the preseason's offers (W4).
 * Its facts are the new season's, the day it opens on, what the year makes
 * of players and staff (plans 16 and 29), every club's budget (plan 30), then
 * `career.objectivesSet`, then the closed season's offers that lapse and the
 * preseason's (plan 14 §6, O7), then the market's and the players' requests
 * that nobody answered, the contracts that end (plan 17, R5), the managers
 * that vacant clubs hire and those that retire (plan 52), what the AI clubs
 * grant their players and what the user's ask of the new season, the decision
 * that ends with the old one or comes with the new (plan 55), and what only
 * the news tell (plan 22, N1).
 * Its seed comes from the closed season's by its own stream, so every year
 * draws apart.
 */
export function nextSeason(state: CareerState): Outcome<CareerState> {
	const { career } = state;
	const closed = career?.season.season;
	if (!career || !closed || !finished(closed)) return wrongAction;
	if (offersToAnswer(career.offers, !career.sacked).length) return wrongAction;
	const year = openYear(career, closed);
	if (!year.ok) return year;
	const { session } = year;
	const opened = session.season;
	const result = closedResult(career, closed.year);
	const records = withClosedSeason(career, closed);
	const rows = state.setup.recordRows?.();
	const squads = rows && squadPopularity(career, rows);
	const money = setBudgets(opened, {
		closed,
		content: undefined,
		finances: career.finances,
		objectiveChanges: career.objectiveChanges,
		fans: career.finances && movedFans(closed, career.finances, squads),
	});
	const { finances } = money;
	// The boards look one season back at most, as the facts read back tell.
	const objectiveChanges = career.objectiveChanges.filter(
		({ season: changed }) => changed >= closed.year,
	);
	const { development, staffDevelopment } = year;
	const carried = { finances, objectiveChanges, development, staffDevelopment };
	const board = career.sacked
		? null
		: clubObjectives(opened, carried)(career.team);
	const aiBoards = reviewAiBoards(
		opened,
		{ ...career, ...carried },
		career.aiBoards,
	);
	const offers = preseasonDraw(
		{ ...career, records, finances },
		opened,
		impatientClubs({ ...career, ...carried, aiBoards }, opened),
	);
	// No negotiation goes on in another season (plan 17, #1617).
	const market = expireOffers(career, () => true);
	const requests = closeRequests(market.career, closed);
	const contracts = settleContracts({
		// The clubs renew with the money of the season that opens.
		career: { ...requests.career, season: session, ...carried },
		season: opened,
		day: dayOf(session),
	});
	const hired = handOver({
		...contracts.career,
		objectives: board?.objectives ?? [],
		verdicts: [],
		history: result ? [...career.history, result] : career.history,
		offers,
		records,
		managers: closeManagerSeasons(career.managers, closed),
		aiBoards,
	});
	const retired = retireIdle(hired.career);
	const heard = hearInPreseason(retired.career, closed, contracts.renewed);
	const asked = askInPreseason(heard.career, closed);
	const decided = openSeasonDilemmas(state.setup, career, asked.career);
	return {
		ok: true,
		state: { ...state, career: decided.career },
		facts: [
			...year.facts,
			...money.facts,
			...(board ? [{ type: "career.objectivesSet", ...board }] : []),
			...career.offers.map(({ offerId }) => ({
				type: "career.offerExpired",
				offerId,
			})),
			...offers.map(receivedFact),
			...market.facts,
			...requests.facts,
			...contracts.facts,
			...hired.facts,
			...retired.facts,
			...heard.facts,
			...asked.facts,
			...decided.facts,
			...toldInNews(career, asked.career, rows),
		],
	};
}
