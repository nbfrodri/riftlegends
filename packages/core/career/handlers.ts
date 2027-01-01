import { careerCommands, careerQueries } from "@rift-legends/contracts";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "../competition/handlers";
import { type CommandHandler, createDispatcher } from "../server/dispatcher";
import { reject } from "../server/reject";
import { withDevelopment } from "./aging";
import { applyAiVerdicts } from "./ai-boards";
import { newlyInDanger } from "./board-view";
import type { CareerState } from "./career";
import { acceptOffer, declineOffer } from "./club-change";
import { clubFansView } from "./club-fans-view";
import { clubManager } from "./club-manager";
import { careerTeams } from "./clubs";
import { createCareer } from "./create-career";
import { answerDilemma, dilemmaView } from "./dilemmas/answer";
import { withDilemmas } from "./dilemmas/cycle";
import { promisesView } from "./dilemmas/promises-view";
import { marketDirector } from "./director-view";
import { careerAdvice } from "./draft-advice";
import { askMore } from "./finances";
import { financesView } from "./finances-view";
import { following } from "./follow";
import { waitingMail } from "./mail/waiting";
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
import { delegateOffer, instructDirector } from "./market-director";
import { marketPlayers, marketStaff } from "./market-lists";
import { marketNegotiations } from "./market-negotiations";
import { marketOpening } from "./market-opening";
import { marketOpinions } from "./market-opinions";
import { marketOutlook } from "./market-outlook";
import { marketOverview } from "./market-overview";
import { marketQuote } from "./market-quote";
import { marketAppraisal } from "./market-reasons";
import { nextSeason } from "./next-season";
import { updateOffers } from "./offer-flow";
import { careerOffers, careerOverview, careerSeasonOverview } from "./overview";
import { answerRequest, withRequests } from "./requests";
import { enableSacking } from "./sacking-state";
import { cancelSearch, marketSearches, startSearch } from "./search/orders";
import { closeSearches } from "./search/state";
import { orRest } from "./season-days";
import { careerSoloqView } from "./soloq";
import { assignStaff, withSeriesStaff } from "./staff";
import { staffOpinions } from "./staff-opinions";
import { staffOpening, staffOutlook } from "./staff-outlook";
import { handOver } from "./succession";
import { userBoard } from "./user-board";
import { orWait } from "./waiting";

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
		const season = withSeriesStaff(career, outcome.state);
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

const withSearches = following((before, career) => {
	const step = { career, facts: [] };
	if (before.season.season?.year !== career.season.season?.year)
		return closeSearches(step, "seasonEnded");
	return before.team !== career.team || career.sacked
		? closeSearches(step, "changedClub")
		: step;
});

/** A career that ended is read-only (W3). */
const unlessEnded =
	<P>(
		handler: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) =>
		state.career?.ended ? reject("career-ended") : handler(state, payload);

/** A command of the season in play that only the user's own club takes. */
const inClub = <P>(handler: CommandHandler<SeasonSession, P>) =>
	unlessEnded(withClub(inSeason(handler)));

/** A command that can end the user's series, and its day with it. */
const endsSeries = <P>(handler: CommandHandler<SeasonSession, P>) =>
	unlessEnded(
		withClub(withDilemmas(withRequests(withSearches(inSeason(handler))))),
	);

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
			"career.nextSeason": unlessEnded(withSearches(nextSeason)),
			"career.acceptOffer": unlessEnded(
				withDilemmas(withRequests(withSearches(acceptOffer))),
			),
			"career.declineOffer": unlessEnded(declineOffer),
			"search.start": unlessEnded(withClub(startSearch)),
			"search.cancel": unlessEnded(withClub(cancelSearch)),
			"staff.assign": unlessEnded(assignStaff),
			"finance.askMore": unlessEnded(withClub(askMore)),
			"dilemma.answer": unlessEnded(withClub(answerDilemma)),
			"market.offer": unlessEnded(
				withClub(withDilemmas(withRequests(offerPlayer))),
			),
			"market.instruct": unlessEnded(withClub(instructDirector)),
			"market.delegate": unlessEnded(
				withClub(withDilemmas(withRequests(delegateOffer))),
			),
			"market.withdraw": unlessEnded(withClub(withdrawOffer)),
			"market.answer": unlessEnded(
				withClub(withDilemmas(withRequests(answerOffer))),
			),
			"market.answerRequest": unlessEnded(
				withClub(withRequests(answerRequest)),
			),
			"market.setListed": unlessEnded(withClub(withRequests(listPlayer))),
			"contract.release": unlessEnded(
				withClub(withDilemmas(withRequests(releasePlayer))),
			),
			"staff.offer": unlessEnded(withClub(offerStaff)),
			"staff.release": unlessEnded(withClub(withDilemmas(releaseStaff))),
			"season.playDay": unlessEnded(
				orWait(
					withDilemmas(
						withRequests(
							withSearches(
								afterMarket(inSeason(orRest(commands["season.playDay"]))),
							),
						),
					),
				),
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
			"competition.race": fromSeason(queries["competition.race"]),
			"competition.ahead": fromSeason(queries["competition.ahead"]),
			"competition.bracket": fromSeason(queries["competition.bracket"]),
			"competition.draw": fromSeason(queries["competition.draw"]),
			"competition.schedule": fromSeason(queries["competition.schedule"]),
			"competition.qualified": fromSeason(queries["competition.qualified"]),
			"competition.pickRecords": fromSeason(queries["competition.pickRecords"]),
			"season.overview": careerSeasonOverview,
			"team.profile": fromSeason(queries["team.profile"]),
			"season.seriesSummary": fromSeason(queries["season.seriesSummary"]),
			"season.matchView": fromSeason(queries["season.matchView"]),
			"season.seriesInPlay": fromSeason(queries["season.seriesInPlay"]),
			"draft.view": fromSeason(queries["draft.view"]),
			"draft.advice": ({ career }) =>
				career?.season.human
					? careerAdvice(career, career.season.human)
					: queries["draft.advice"](NO_SEASON, {}),
			"match.preview": fromSeason(queries["match.preview"]),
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
				return "players" in view
					? { ...view, players: withDevelopment(state, view.players) }
					: view;
			},
			"career.overview": careerOverview,
			"career.offers": careerOffers,
			"career.waitingMail": waitingMail,
			"career.dilemma": dilemmaView,
			"career.promises": promisesView,
			"career.finances": financesView,
			"career.clubFans": clubFansView,
			"career.soloq": careerSoloqView,
			"market.overview": marketOverview,
			"market.searches": marketSearches,
			"market.players": marketPlayers,
			"market.staff": marketStaff,
			"market.appraisal": marketAppraisal,
			"market.outlook": (state, asked) =>
				"staff" in asked
					? staffOutlook(state, asked)
					: marketOutlook(state, asked),
			"market.opinions": (state, asked) =>
				"staff" in asked
					? staffOpinions(state, asked)
					: marketOpinions(state, asked),
			"market.opening": (state, asked) =>
				"staff" in asked
					? staffOpening(state, asked)
					: marketOpening(state, asked),
			"market.quote": marketQuote,
			"market.negotiations": marketNegotiations,
			"market.director": marketDirector,
			"career.manager": clubManager,
			"career.teams": careerTeams,
		},
	},
);
