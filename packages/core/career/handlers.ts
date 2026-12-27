import { careerCommands, careerQueries } from "@rift-legends/contracts";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "../competition/handlers";
import { scoutDatabase } from "../scouting/database";
import { type CommandHandler, createDispatcher } from "../server/dispatcher";
import { reject } from "../server/reject";
import { applyAiVerdicts } from "./ai-boards";
import { newlyInDanger } from "./board-view";
import { type Career, type CareerState, createCareer } from "./career";
import { acceptOffer, declineOffer } from "./club-change";
import { clubFansView } from "./club-fans-view";
import { clubManager } from "./club-manager";
import { careerTeams } from "./clubs";
import { askMore } from "./finances";
import { financesView } from "./finances-view";
import {
	afterMarket,
	answerOffer,
	listPlayer,
	offerPlayer,
	offerStaff,
	releasePlayer,
	releaseStaff,
	withdrawOffer,
} from "./market-commands";
import { marketPlayers, marketStaff } from "./market-lists";
import { marketNegotiations } from "./market-negotiations";
import { marketOpening } from "./market-opening";
import { marketOpinions } from "./market-opinions";
import { marketOutlook } from "./market-outlook";
import { marketOverview } from "./market-overview";
import { marketQuote } from "./market-quote";
import { marketAppraisal } from "./market-reasons";
import { nextSeason } from "./next-season";
import { resolveObjectives } from "./objectives";
import { updateOffers, withClosedSeason } from "./offer-flow";
import { offersToAnswer } from "./offers";
import { careerOffers, careerOverview } from "./overview";
import { answerRequest, withRequests } from "./requests";
import { sackingReason } from "./sacking";
import { currentSeason, enableSacking, isProtectedYear } from "./sacking-state";
import { assignStaff, leaveStaff } from "./staff";
import { handOver } from "./succession";
import { dayOf, waitIsOver, withoutUser } from "./waiting";

// The career's catalog (plan 13, P1): `career.create` and the season's own
// handlers, run on the season the career holds (C3).

// A different league can finish a split without a verdict for the user.
const isBoardResult = ({ type }: { type: string }) =>
	type === "competition.stageFinished" || type === "competition.qualified";

/**
 * A season command on the career's season; before the career, `wrong-action`.
 * The same block records verdicts and sackings (O3, D7), then expires old
 * offers and draws those of newly vacant clubs (O11, O12). The vacant clubs
 * without an open offer hire (plan 52, H1). The board of a sacked user judges
 * nothing more.
 */
const inSeason =
	<P>(
		handler: CommandHandler<SeasonSession, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const { career } = state;
		if (!career) return reject("wrong-action");
		const outcome = handler(career.season, payload);
		if (!outcome.ok) return outcome;
		const season = outcome.state;
		const board = userBoard(career, season);
		const judged = outcome.facts.some(isBoardResult);
		const ai = judged
			? applyAiVerdicts(career, season.season)
			: {
					aiBoards: career.aiBoards,
					managers: career.managers,
					vacancies: [],
					facts: [],
				};
		const offers = updateOffers(career, season, ai.vacancies);
		const next = handOver({
			...career,
			...board.changes,
			aiBoards: ai.aiBoards,
			managers: ai.managers,
			offers: offers.offers,
		});
		return {
			ok: true,
			state: { ...state, career: next.career },
			facts: [
				...outcome.facts,
				...board.facts,
				...ai.facts,
				...offers.facts,
				...next.facts,
				...(judged ? newlyInDanger(career, next.career) : []),
			],
		};
	};

/** Commands of the user's own club: a sacked user has none (D8). */
const withClub =
	<P>(
		handler: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) =>
		state.career?.sacked ? reject("wrong-action") : handler(state, payload);

/** A career that ended is read-only (W3). */
const unlessEnded =
	<P>(
		handler: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) =>
		state.career?.ended ? reject("career-ended") : handler(state, payload);

/**
 * `season.playDay` while the user waits for a club: every open offer is
 * answered first (W2), and the season they had until does not start (W3).
 */
const orWait =
	<P>(
		playDay: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const { career } = state;
		if (!career?.sacked) return playDay(state, payload);
		if (offersToAnswer(career.offers, false).length)
			return reject("wrong-action", { expected: "career.acceptOffer" });
		// The day must be the next one, as in any season, to end the career.
		const played = playDay(state, payload);
		if (!played.ok || !waitIsOver(career)) return played;
		const ended = "unemployed";
		return {
			ok: true,
			state: { ...state, career: { ...career, ended } },
			facts: [{ type: "career.ended", reason: ended }],
		};
	};

/**
 * What the user's board says of `season` after a command: its new verdicts
 * and, if they end the stint, the sacking, which leaves the season to the AI
 * and starts the wait for offers (D7, W1).
 */
function userBoard(career: Career, season: SeasonSession) {
	const verdicts =
		season.season && !career.sacked
			? resolveObjectives(
					season.season,
					career.team,
					career.objectives,
					career.verdicts.map(({ objective }) => objective),
				)
			: [];
	if (!season.season || !verdicts.length)
		return { changes: { season }, facts: [] };
	const judged = { season, verdicts: [...career.verdicts, ...verdicts] };
	const resolved = verdicts.map((verdict) => ({
		type: "career.objectiveResolved",
		...verdict,
	}));
	const sacked = sackedBy({ ...career, ...judged });
	if (!sacked) return { changes: judged, facts: resolved };
	const day = dayOf(season);
	const left = leaveStaff({ ...career, season }, day);
	const { staffPositions, tenures } = left.career;
	return {
		changes: {
			...judged,
			staffPositions,
			tenures,
			season: withoutUser(season),
			// What the club wins from here on is not the user's.
			records: withClosedSeason(career, season.season),
			sacked,
			waitingSince: day,
		},
		facts: [
			...resolved,
			{ type: "career.sacked", ...sacked },
			{ type: "career.vacancyOpened", team: career.team },
			{ type: "career.waitingStarted", day, until: sacked.season + 1 },
			...left.facts,
		],
	};
}

/** Each new verdict can end the stint, except in its first season (D10). */
function sackedBy(career: Career): Career["sacked"] {
	const { history, sacking } = career;
	if (!sacking || isProtectedYear(career)) return null;
	const season = currentSeason(career);
	const reason = season && sackingReason([...history, season]);
	return season && reason ? { season: season.season, reason } : null;
}

/** A command of the season in play that only the user's own club takes. */
const inClub = <P>(handler: CommandHandler<SeasonSession, P>) =>
	unlessEnded(withClub(inSeason(handler)));

/** A command that can end the user's series, and its day with it. */
const endsSeries = <P>(handler: CommandHandler<SeasonSession, P>) =>
	unlessEnded(withClub(withRequests(inSeason(handler))));

/** Before the career, the season's queries answer as for no season. */
const NO_SEASON = seasonStateWith(() => []);

const fromSeason =
	<P, V>(handler: (state: SeasonSession, params: P) => V) =>
	(state: CareerState, params: P) =>
		handler(state.career?.season ?? NO_SEASON, params);

const { commands, queries } = seasonDispatcher.handlers;

export const careerDispatcher = createDispatcher<CareerState>()(
	{ commands: careerCommands, queries: careerQueries },
	{
		commands: {
			"career.create": unlessEnded(createCareer),
			"career.enableSacking": unlessEnded(enableSacking),
			"career.nextSeason": unlessEnded(nextSeason),
			"career.acceptOffer": unlessEnded(withRequests(acceptOffer)),
			"career.declineOffer": unlessEnded(declineOffer),
			"staff.assign": unlessEnded(assignStaff),
			"finance.askMore": unlessEnded(withClub(askMore)),
			"market.offer": unlessEnded(withClub(withRequests(offerPlayer))),
			"market.withdraw": unlessEnded(withClub(withdrawOffer)),
			"market.answer": unlessEnded(withClub(withRequests(answerOffer))),
			"market.answerRequest": unlessEnded(
				withClub(withRequests(answerRequest)),
			),
			"market.setListed": unlessEnded(withClub(withRequests(listPlayer))),
			"contract.release": unlessEnded(withClub(withRequests(releasePlayer))),
			"staff.offer": unlessEnded(withClub(offerStaff)),
			"staff.release": unlessEnded(withClub(releaseStaff)),
			"season.playDay": unlessEnded(
				orWait(withRequests(afterMarket(inSeason(commands["season.playDay"])))),
			),
			"season.playSeries": endsSeries(commands["season.playSeries"]),
			"season.simulateSeries": endsSeries(commands["season.simulateSeries"]),
			"side.choose": inClub(commands["side.choose"]),
			"draft.ban": inClub(commands["draft.ban"]),
			"draft.pick": inClub(commands["draft.pick"]),
			"draft.timeout": inClub(commands["draft.timeout"]),
			"draft.ai": inClub(commands["draft.ai"]),
			"draft.roles": inClub(commands["draft.roles"]),
			"match.play": endsSeries(commands["match.play"]),
		},
		queries: {
			"competition.standings": fromSeason(queries["competition.standings"]),
			"competition.destinations": fromSeason(
				queries["competition.destinations"],
			),
			"competition.bracket": fromSeason(queries["competition.bracket"]),
			"competition.draw": fromSeason(queries["competition.draw"]),
			"competition.schedule": fromSeason(queries["competition.schedule"]),
			"competition.qualified": fromSeason(queries["competition.qualified"]),
			"competition.pickRecords": fromSeason(queries["competition.pickRecords"]),
			"season.overview": fromSeason(queries["season.overview"]),
			"team.profile": fromSeason(queries["team.profile"]),
			"season.seriesSummary": fromSeason(queries["season.seriesSummary"]),
			"season.matchView": fromSeason(queries["season.matchView"]),
			"season.seriesInPlay": fromSeason(queries["season.seriesInPlay"]),
			"draft.view": fromSeason(queries["draft.view"]),
			"match.plan": fromSeason(queries["match.plan"]),
			"match.view": fromSeason(queries["match.view"]),
			"series.summary": fromSeason(queries["series.summary"]),
			"draft.champion": fromSeason(queries["draft.champion"]),
			"series.options": fromSeason(queries["series.options"]),
			"content.database": (state, params) => {
				const view = queries["content.database"](
					state.career?.season ?? NO_SEASON,
					params,
				);
				if ("staff" in view && view.staff && state.career)
					Object.assign(view.staff.positions, state.career.staffPositions);
				if (params.scouting && state.career && "players" in view)
					return {
						...view,
						players: scoutDatabase(view.players, state.career),
					};
				return view;
			},
			"career.overview": careerOverview,
			"career.offers": careerOffers,
			"career.finances": financesView,
			"career.clubFans": clubFansView,
			"market.overview": marketOverview,
			"market.players": marketPlayers,
			"market.staff": marketStaff,
			"market.appraisal": marketAppraisal,
			"market.outlook": marketOutlook,
			"market.opinions": marketOpinions,
			"market.opening": marketOpening,
			"market.quote": marketQuote,
			"market.negotiations": marketNegotiations,
			"career.manager": clubManager,
			"career.teams": careerTeams,
		},
	},
);
