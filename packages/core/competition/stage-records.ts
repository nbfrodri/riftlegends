import type { RunningSeason } from "./handlers";
import { localFixtureId } from "./season-stages";
import type { StageRef } from "./stage-model";

/** The series records of a stage, by their id inside its calendar. */
export const stageRecords = (season: RunningSeason, ref: StageRef) =>
	new Map(
		[...season.records.values()]
			.filter((r) => r.competition === ref.competition && r.stage === ref.stage)
			.map((r) => [localFixtureId(r.id), r]),
	);
