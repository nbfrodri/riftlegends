import type {
	OddsRequest,
	OddsView,
	TeamStrategy,
	WinChance,
} from "@rift-legends/contracts";
import type { Career, CareerState } from "../career/career";
import { advisingPositions } from "../career/staff";
import type { SeasonSession } from "../competition/handlers";
import { playSeries } from "../competition/season-human";
import { humanTeam } from "../draft/outcome";
import { type SeriesState, seriesCommands } from "../draft/series";
import { bestAnalyst } from "../staff/analyst";
import { aiPositions } from "../staff/positions";
import { gameOdds, type Odds, resumeGameOdds, seriesOdds } from "./estimate";
import { ODDS_SAMPLES } from "./seeds";
import { draftEffect, winChance } from "./win-chance";

/** Showing every sample would give the exact estimate away (plan 37, P4). */
const DISCLOSED_EVERY = 30;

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
		? advisingPositions(career, team)
		: aiPositions(members).positions;
	const analyst = bestAnalyst(slots, members, "analysis");
	return {
		analyst,
		name: members.find((m) => m.id === analyst?.person)?.name ?? null,
	};
}

/** The one series this session is previewing or playing. Never part of a save. */
interface Forecast {
	readonly id: string;
	/** Fixed at the first sight of the series: another one would narrow it down. */
	readonly by: ReturnType<typeof reporter>;
	readonly slot: 0 | 1;
	/** What the samples were drawn with; other lineups need new ones. */
	readonly content: SeriesState["content"];
	readonly match: SeriesState["match"];
	/** The last range or word of the series the user could see. */
	shown?: WinChance;
	/** Samples of the series so far, for when its preview is interrupted. */
	partial?: Odds;
	/** Of each game before its draft, by the score it starts with. */
	readonly before: Map<string, Before>;
	readonly running: Map<string, Odds>;
	/** Both moments, once finished. */
	readonly after: Map<string, OddsView>;
	/** The draft and the strategy last asked for of each game, by its number. */
	readonly plans: Map<number, Plan>;
}

/** The chance before a draft, and the games won it comes from. */
interface Before {
	readonly shown: WinChance;
	readonly won: number;
}

interface Plan {
	readonly draft: SeriesState;
	readonly strategy: TeamStrategy;
}

/** The score and the used champions a game starts with, not just its number:
 * two quick drafts of the same teams share the series' id. */
const scoreOf = ({ outcomes, previous }: SeriesState) =>
	JSON.stringify([outcomes, previous]);

function chance(
	f: Forecast,
	game: number,
	odds: Odds,
	kind: "game" | "series",
) {
	return winChance(
		{ series: f.id, game, samples: odds.samples, won: odds[kind][f.slot] },
		f.by.analyst,
	);
}

const beforeDraft = (f: Forecast, game: number, odds: Odds): Before => ({
	shown: chance(f, game, odds, "game"),
	won: odds.game[f.slot],
});

/** A sample between two steps the user can see yields `null`. */
function* preview(f: Forecast, draft: SeriesState) {
	const progressive = draft.config?.format === "bo5";
	for (const odds of seriesOdds(draft, f.id, f.partial)) {
		f.partial = odds;
		const done = odds.samples === ODDS_SAMPLES;
		if (done) f.before.set(scoreOf(draft), beforeDraft(f, 1, odds));
		if (done || (progressive && odds.samples % DISCLOSED_EVERY === 0)) {
			f.shown = chance(f, 1, odds, "series");
			yield { chance: f.shown, name: f.by.name };
		} else yield null;
	}
}

/** The samples left of the current game before its draft. */
function gameLeft(f: Forecast, draft: SeriesState, score: string) {
	const from =
		f.running.get(score) ?? (draft.game === 1 ? f.partial : undefined);
	return from
		? resumeGameOdds(draft, f.id, from)
		: gameOdds(draft, f.id, "beforeDraft");
}

function* compare(
	f: Forecast,
	draft: SeriesState,
	key: string,
	strategy: TeamStrategy,
) {
	const { game } = draft;
	const score = scoreOf(draft);
	let before = f.before.get(score);
	if (!before)
		for (const odds of gameLeft(f, draft, score)) {
			f.running.set(score, odds);
			if (odds.samples === ODDS_SAMPLES) {
				before = beforeDraft(f, game, odds);
				f.before.set(score, before);
				yield { before: before.shown, after: null };
			} else yield null;
		}
	if (!before) return;
	for (const odds of gameOdds(draft, f.id, "afterDraft", strategy)) {
		if (odds.samples === ODDS_SAMPLES) {
			const view: OddsView = {
				before: before.shown,
				after: chance(f, game, odds, "game"),
				moved: draftEffect(before.won, odds.game[f.slot]),
			};
			f.after.set(key, view);
			yield view;
		} else yield null;
	}
}

function seriesReading(f: Forecast, draft: SeriesState): Reading {
	const view = { chance: f.shown ?? null, name: f.by.name };
	return view.chance?.provisional === false
		? { view }
		: { view, steps: preview(f, draft) };
}

function planReading(f: Forecast, { draft, strategy }: Plan): Reading {
	const score = scoreOf(draft);
	const key = JSON.stringify([score, draft.draft, strategy]);
	const done = f.after.get(key);
	if (done) return { view: done };
	const before = f.before.get(score);
	return {
		view: before ? { before: before.shown, after: null } : null,
		steps: compare(f, draft, key, strategy),
	};
}

/** Whether a game of the series was played from `plan`, with its very draft. */
function playedFrom({ draft: plan }: Plan, series: SeriesState) {
	const { draft, game, outcomes, previous } = plan;
	if (!draft) return false;
	const picks = {
		[draft.blue]: draft.picks.blue,
		[draft.red]: draft.picks.red,
	};
	return (
		JSON.stringify([outcomes, [...previous, picks]]) ===
		JSON.stringify([
			series.outcomes.slice(0, game - 1),
			series.previous.slice(0, game),
		])
	);
}

/**
 * The chances around the draft of a game already played (#2258): the ones its
 * plan had, whoever won. A session that never saw that plan has none.
 */
function resultReading(
	f: Forecast | undefined,
	series: SeriesState,
	game: number,
): Reading | undefined {
	const plan = f?.plans.get(game);
	if (f && plan && playedFrom(plan, series)) return planReading(f, plan);
}

/** The user's side of the source; nothing when it has no chance to give. */
function subject(state: State, params: Request) {
	const input = source(state, params);
	const config = input?.draft.config;
	const mine = config && humanTeam(config);
	if (!input || !config || !mine) return;
	if (params.screen === "plan" && input.draft.phase !== "result") return;
	return { ...input, mine, slot: config.teams[0] === mine ? 0 : 1 } as const;
}

/**
 * Reads the user's chances of the series a session previews or plays. Who
 * gives them (or that nobody does) is fixed on first sight, even if the screen
 * closes before the first sample. One `next()` of the steps runs at most one
 * sample, so the caller can answer other requests in between. Without a series
 * of the user for that screen it reads nothing.
 */
export function createOddsReader() {
	let current: Forecast | undefined;
	return (state: State, params: Request): Reading | undefined => {
		const input = subject(state, params);
		if (!input) return;
		const { draft, id, career, mine, slot } = input;
		const { content, match } = draft;
		const seen = current?.id === id ? current : undefined;
		if (params.screen === "result")
			return resultReading(seen, draft, params.game);
		const forecast: Forecast =
			seen?.content === content && seen.match === match
				? seen
				: {
						id,
						by: seen?.by ?? reporter(draft, mine, career),
						slot,
						content,
						match,
						before: new Map(),
						running: new Map(),
						after: new Map(),
						plans: new Map(),
					};
		current = forecast;
		if (params.screen !== "plan") return seriesReading(forecast, draft);
		const plan = { draft, strategy: params.strategy };
		forecast.plans.set(draft.game, plan);
		return planReading(forecast, plan);
	};
}
