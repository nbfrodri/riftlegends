import { careerCommands, careerQueries } from "@rift-legends/contracts";
import { createDispatcher } from "../server/dispatcher";
import { type CareerState, createCareer } from "./career";

const notYet = (): never => {
	throw new Error("Not implemented (#728)");
};

export const careerDispatcher = createDispatcher<CareerState>()(
	{ commands: careerCommands, queries: careerQueries },
	{
		commands: {
			"career.create": createCareer,
			"season.playDay": notYet,
			"season.playSeries": notYet,
			"season.simulateSeries": notYet,
			"side.choose": notYet,
			"draft.ban": notYet,
			"draft.pick": notYet,
			"draft.timeout": notYet,
			"draft.ai": notYet,
			"draft.roles": notYet,
			"match.play": notYet,
		},
		queries: {
			"competition.standings": notYet,
			"competition.bracket": notYet,
			"competition.draw": notYet,
			"competition.schedule": notYet,
			"competition.qualified": notYet,
			"competition.pickRecords": notYet,
			"season.overview": notYet,
			"team.profile": notYet,
			"season.seriesSummary": notYet,
			"season.matchView": notYet,
			"draft.view": notYet,
			"match.plan": notYet,
			"match.view": notYet,
			"series.summary": notYet,
			"draft.champion": notYet,
			"series.options": notYet,
			"content.database": notYet,
		},
	},
);
