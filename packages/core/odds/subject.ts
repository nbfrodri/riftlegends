import type { OddsRequest } from "@rift-legends/contracts";
import type { CareerState } from "../career/career";
import type { SeasonSession } from "../competition/handlers";
import { playSeries } from "../competition/season-human";
import { humanTeam } from "../draft/outcome";
import { type SeriesState, seriesCommands } from "../draft/series";

export type OddsState = SeriesState | SeasonSession | CareerState;
export type OddsParams = Exclude<OddsRequest, { screen: "cancel" }>;
function quickPreview(
	state: SeriesState,
	params: Extract<OddsParams, { screen: "quick" }>,
) {
	if (state.config) return;
	const { content, teams, format, fearless } = params;
	const set = state.library[content]?.();
	if (
		!set ||
		!teams.every((id) => set.match.teams.some((team) => team.id === id))
	)
		return;
	const start = seriesCommands["series.start"](
		{ ...state, ...set },
		{
			teams,
			format,
			fearless,
			timer: false,
			seed: 0,
			ai: [null, "coach"],
			pool: set.content.champions.map((champion) => champion.id),
		},
	);
	return start.ok ? start.state : undefined;
}

function quickSource(state: SeriesState, params: OddsParams) {
	const draft =
		params.screen === "quick"
			? quickPreview(state, params)
			: params.screen === "preview"
				? undefined
				: state;
	const config = draft?.config;
	if (!draft || !config) return;
	const content =
		params.screen === "quick"
			? params.content
			: (config.content ?? "fictional");
	return {
		draft,
		id: JSON.stringify([content, config.teams, config.format, config.fearless]),
		career: undefined,
	};
}

function source(state: OddsState, params: OddsParams) {
	if ("phase" in state) return quickSource(state, params);
	if (params.screen === "quick") return;
	const career = "setup" in state ? state.career : undefined;
	const session = "setup" in state ? career?.season : state;
	if (!session?.season) return;
	let human = session.human;
	if (params.screen === "preview") {
		const start = playSeries(session, { series: params.series, timer: false });
		if (!start.ok) return;
		human = start.state.human;
	}
	if (!human) return;
	return {
		draft: human.state,
		id: JSON.stringify([session.season.year, human.slot.id]),
		career,
	};
}

/** The user's side of the source; nothing when it has no chance to give. */
export function subject(state: OddsState, params: OddsParams) {
	const input = source(state, params);
	const config = input?.draft.config;
	const mine = config && humanTeam(config);
	if (!input || !config || !mine) return;
	if (params.screen === "plan" && input.draft.phase !== "result") return;
	return { ...input, mine, slot: config.teams[0] === mine ? 0 : 1 } as const;
}
