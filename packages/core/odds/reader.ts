import type {
	OddsRequest,
	OddsView,
	TeamStrategy,
	WinChance,
} from "@rift-legends/contracts";
import type { Career, CareerState } from "../career/career";
import { teamPositions } from "../career/staff";
import type { SeasonSession } from "../competition/handlers";
import { playSeries } from "../competition/season-human";
import { humanTeam } from "../draft/outcome";
import { type SeriesState, seriesCommands } from "../draft/series";
import { type BestAnalyst, bestAnalyst } from "../staff/analyst";
import { aiPositions } from "../staff/positions";
import { gameOdds, type Odds, seriesOdds } from "./estimate";
import { ODDS_SAMPLES } from "./seeds";
import { winChance } from "./win-chance";

type State = SeriesState | SeasonSession | CareerState;
type Request = Exclude<OddsRequest, { screen: "cancel" }>;
interface Reading {
	view: OddsView | null;
	steps?: Generator<OddsView | null, void>;
}

function quickPreview(
	state: SeriesState,
	params: Extract<Request, { screen: "quick" }>,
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

function quickSource(state: SeriesState, params: Request) {
	const draft =
		params.screen === "quick"
			? quickPreview(state, params)
			: params.screen === "plan"
				? state
				: undefined;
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

function source(state: State, params: Request) {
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

function reporter(draft: SeriesState, team: string, career?: Career) {
	const members = draft.match?.staff?.filter((m) => m.team === team) ?? [];
	const slots = career
		? teamPositions(career, team)
		: aiPositions(members).positions;
	const analyst = bestAnalyst(slots, members, "analysis");
	return {
		analyst,
		name: members.find((m) => m.id === analyst?.person)?.name ?? null,
	};
}

/** The one series this session is previewing or playing. Never part of a save. */
interface Forecast {
	id: string;
	analyst: BestAnalyst | undefined;
	name: string | null;
	slot: 0 | 1;
	preview?: OddsView;
	before: Map<number, WinChance>;
	after: Map<string, WinChance>;
}

function chance(
	f: Forecast,
	game: number,
	odds: Odds,
	kind: "game" | "series",
) {
	return winChance(
		{ series: f.id, game, samples: odds.samples, won: odds[kind][f.slot] },
		f.analyst,
	);
}

function* preview(f: Forecast, draft: SeriesState) {
	const progressive = draft.config?.format === "bo5" && f.analyst;
	for (const odds of seriesOdds(draft, f.id)) {
		const done = odds.samples === ODDS_SAMPLES;
		if (done) f.before.set(1, chance(f, 1, odds, "game"));
		if (!done && !(progressive && odds.samples % 30 === 0)) {
			yield null;
			continue;
		}
		const view = { chance: chance(f, 1, odds, "series"), name: f.name };
		if (done) f.preview = view;
		yield view;
	}
}

function* compare(
	f: Forecast,
	draft: SeriesState,
	key: string,
	strategy: TeamStrategy,
) {
	const game = draft.game;
	let before = f.before.get(game);
	if (!before) {
		for (const odds of gameOdds(draft, f.id, "beforeDraft")) {
			if (odds.samples === ODDS_SAMPLES) {
				before = chance(f, game, odds, "game");
				f.before.set(game, before);
			}
			yield null;
		}
	}
	if (!before) return;
	for (const odds of gameOdds(draft, f.id, "afterDraft", strategy)) {
		if (odds.samples !== ODDS_SAMPLES) {
			yield null;
			continue;
		}
		const after = chance(f, game, odds, "game");
		f.after.set(key, after);
		yield { before, after };
	}
}

function reading(
	current: Forecast,
	draft: SeriesState,
	params: Request,
): Reading {
	if (params.screen !== "plan") {
		return current.preview
			? { view: current.preview }
			: { view: null, steps: preview(current, draft) };
	}
	const key = JSON.stringify([draft.game, draft.draft?.roles, params.strategy]);
	const before = current.before.get(draft.game);
	const after = current.after.get(key);
	return before && after
		? { view: { before, after } }
		: { view: null, steps: compare(current, draft, key, params.strategy) };
}

/** Fix the analyst (including a vacancy) on first sight, even if the screen
 * closes before the first sample. One next() does at most one sample. */
export function createOddsReader() {
	let current: Forecast | undefined;
	return (state: State, params: Request): Reading => {
		const input = source(state, params);
		const config = input?.draft.config;
		const mine = config && humanTeam(config);
		if (!input || !config || !mine) throw new RangeError("No user series");
		const { draft, id, career } = input;
		if (params.screen === "plan" && draft.phase !== "result")
			throw new RangeError("No game plan");
		if (current?.id !== id) {
			current = {
				id,
				...reporter(draft, mine, career),
				slot: config.teams[0] === mine ? 0 : 1,
				before: new Map(),
				after: new Map(),
			};
		}
		return reading(current, draft, params);
	};
}
