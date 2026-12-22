import { careerCommands, careerQueries } from "@rift-legends/contracts";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "../competition/handlers";
import { type CommandHandler, createDispatcher } from "../server/dispatcher";
import { applyAiVerdicts } from "./ai-boards";
import {
	type Career,
	type CareerState,
	createCareer,
	enableSacking,
} from "./career";
import { acceptOffer, declineOffer } from "./club-change";
import { nextSeason } from "./next-season";
import { resolveObjectives } from "./objectives";
import { updateOffers } from "./offer-flow";
import { careerOverview, careerTeams } from "./overview";
import { sackingReason } from "./sacking";
import { currentSeason } from "./sacking-state";
import { assignStaff } from "./staff";
import { handOver } from "./succession";

// The career's catalog (plan 13, P1): `career.create` and the season's own
// handlers, run on the season the career holds (C3).

// A different league can finish a split without a verdict for the user.
const isBoardResult = ({ type }: { type: string }) =>
	type === "competition.stageFinished" || type === "competition.qualified";

/**
 * A season command on the career's season; before the career, `wrong-action`.
 * The same block records verdicts and sackings (O3, D7), then expires old
 * offers and draws those of newly vacant clubs (O11, O12). The vacant clubs
 * without an open offer hire (plan 52, H1). A sacked user has no club to play
 * with (D8).
 */
const inSeason =
	<P>(
		handler: CommandHandler<SeasonSession, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const { career } = state;
		if (!career || career.sacked)
			return { ok: false, error: { code: "wrong-action", params: {} } };
		const outcome = handler(career.season, payload);
		if (!outcome.ok) return outcome;
		const season = outcome.state;
		const verdicts = season.season
			? resolveObjectives(
					season.season,
					career.team,
					career.objectives,
					career.verdicts.map(({ objective }) => objective),
				)
			: [];
		const resolved = verdicts.length
			? [...career.verdicts, ...verdicts]
			: career.verdicts;
		const sacked = verdicts.length
			? sackedBy({ ...career, season, verdicts: resolved })
			: null;
		const ai = outcome.facts.some(isBoardResult)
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
			season,
			verdicts: resolved,
			aiBoards: ai.aiBoards,
			managers: ai.managers,
			sacked,
			offers: offers.offers,
		});
		return {
			ok: true,
			state: { ...state, career: next.career },
			facts: [
				...outcome.facts,
				...verdicts.map((verdict) => ({
					type: "career.objectiveResolved",
					...verdict,
				})),
				...(sacked
					? [
							{ type: "career.sacked", ...sacked },
							{ type: "career.vacancyOpened", team: career.team },
						]
					: []),
				...ai.facts,
				...offers.facts,
				...next.facts,
			],
		};
	};

/** Each new verdict can end the stint, except in its first season (D10). */
function sackedBy(career: Career): Career["sacked"] {
	const { history, sacking } = career;
	if (!sacking || !history.length) return null;
	const season = currentSeason(career);
	const reason = season && sackingReason([...history, season]);
	return season && reason ? { season: season.season, reason } : null;
}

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
			"career.create": createCareer,
			"career.enableSacking": enableSacking,
			"career.nextSeason": nextSeason,
			"career.acceptOffer": acceptOffer,
			"career.declineOffer": declineOffer,
			"staff.assign": assignStaff,
			"season.playDay": inSeason(commands["season.playDay"]),
			"season.playSeries": inSeason(commands["season.playSeries"]),
			"season.simulateSeries": inSeason(commands["season.simulateSeries"]),
			"side.choose": inSeason(commands["side.choose"]),
			"draft.ban": inSeason(commands["draft.ban"]),
			"draft.pick": inSeason(commands["draft.pick"]),
			"draft.timeout": inSeason(commands["draft.timeout"]),
			"draft.ai": inSeason(commands["draft.ai"]),
			"draft.roles": inSeason(commands["draft.roles"]),
			"match.play": inSeason(commands["match.play"]),
		},
		queries: {
			"competition.standings": fromSeason(queries["competition.standings"]),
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
				return view;
			},
			"career.overview": careerOverview,
			"career.teams": careerTeams,
		},
	},
);
