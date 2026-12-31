import { type ContentSet, competitionCommands } from "@rift-legends/contracts";
import { careerChemistry } from "../competition/chemistry";
import { seasonBody } from "../competition/exhibition";
import { createSeason } from "../competition/handlers";
import { patchZero } from "../meta/power";
import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import { SIM_VERSION } from "../version";
import { reviewAiBoards } from "./ai-boards";
import { type CareerState, seasonOf } from "./career";
import { NO_DILEMMAS } from "./dilemmas/state";
import { initialManagers } from "./managers";
import { NO_MARKET } from "./market-empty";
import { boardObjectives } from "./objectives";
import { openingMoney } from "./opening-money";
import { staffPromotions } from "./staff";
import { tenuresOf } from "./staff-tenure";
import { NOT_WAITING } from "./waiting";

/**
 * The `career.create` command (plan 13, C1): copies the content set, creates
 * the season of its formats with `team` as the user's, and emits
 * `career.created` before the season's facts and the board's objectives
 * after them, then the AI's promotions to head coach (plan 29, P8), in one
 * block.
 */
export function createCareer(
	state: CareerState,
	{
		team,
		content: set,
		seed,
		sacking,
	}: { team: string; content: ContentSet; seed: number; sacking: boolean },
): Outcome<CareerState> {
	if (state.career) return reject("wrong-action");
	const content = state.setup.content[set]();
	const body = seasonBody(set, content);
	if (!body.teams.some(({ id }) => id === team))
		return reject("invalid-format", { path: "team" });
	// Parsed as the exhibition's body is, so both seasons start alike (C3).
	const payload = competitionCommands.kinds["season.create"].parse({
		...body,
		seed,
		humanTeam: team,
	});
	const created = createSeason(
		seasonOf(set, careerChemistry(content)),
		payload,
	);
	if (!created.ok) return created;
	const board = boardObjectives(payload, team);
	const opened = created.state.season;
	const managers = opened ? initialManagers(opened, content, team) : [];
	const money = opened
		? openingMoney(opened, set)
		: { finances: null, contracts: [], facts: [] };
	const promotions = staffPromotions(content);
	const versions = {
		game: state.setup.gameVersion,
		content: content.version,
		sim: SIM_VERSION,
		schema: state.setup.schemaVersion,
	};
	return {
		ok: true,
		state: {
			...state,
			career: {
				id: state.setup.id,
				team,
				versions,
				set,
				content,
				seed,
				development: new Map(),
				sacking,
				sackingChosen: true,
				season: created.state,
				objectives: board.objectives,
				objectiveChanges: [],
				verdicts: [],
				history: [],
				sacked: null,
				...NOT_WAITING,
				offers: [],
				records: [],
				staffPositions: {},
				managers,
				contracts: money.contracts,
				tenures: tenuresOf(
					promotions.map((fact) => ({ year: payload.year, fact })),
				),
				clubMoves: new Map(),
				market: NO_MARKET,
				dilemmas: NO_DILEMMAS,
				meta: patchZero(content.content.champions),
				aiBoards: reviewAiBoards(opened, {
					team,
					sacked: null,
					managers,
					sacking,
					finances: money.finances,
					objectiveChanges: [],
				}),
				finances: money.finances,
				recordRows: state.setup.recordRows,
			},
		},
		facts: [
			{
				type: "career.created",
				id: state.setup.id,
				team,
				content: set,
				seed,
				sacking,
				gameVersion: versions.game,
				contentVersion: versions.content,
				simVersion: versions.sim,
				schemaVersion: versions.schema,
			},
			...created.facts,
			...money.facts,
			{ type: "career.objectivesSet", ...board },
			...promotions,
		],
	};
}
