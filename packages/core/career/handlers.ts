import { careerCommands, careerQueries } from "@rift-legends/contracts";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "../competition/handlers";
import { type CommandHandler, createDispatcher } from "../server/dispatcher";
import { type CareerState, createCareer, enableSacking } from "./career";
import { resolveObjectives } from "./objectives";
import { careerOverview, careerTeams } from "./overview";

// The career's catalog (plan 13, P1): `career.create` and the season's own
// handlers, run on the season the career holds (C3).

/**
 * A season command on the career's season; before the career, `wrong-action`.
 * The board's verdicts that its results allow close the same block (plan 14, O3).
 */
const inSeason =
	<P>(
		handler: CommandHandler<SeasonSession, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const { career } = state;
		if (!career)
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
		return {
			ok: true,
			state: {
				...state,
				career: {
					...career,
					season,
					verdicts: verdicts.length
						? [...career.verdicts, ...verdicts]
						: career.verdicts,
				},
			},
			facts: [
				...outcome.facts,
				...verdicts.map((verdict) => ({
					type: "career.objectiveResolved",
					...verdict,
				})),
			],
		};
	};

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
			"content.database": fromSeason(queries["content.database"]),
			"career.overview": careerOverview,
			"career.teams": careerTeams,
		},
	},
);
