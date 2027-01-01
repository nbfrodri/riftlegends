import {
	CONTRACT_VERSION,
	type CommandRequest,
	type ContentSet,
	type CoreError,
	type DraftView,
	type SeriesOptions,
	type Side,
	type TeamStrategy,
} from "@rift-legends/contracts";
import type { QueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	use,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useOptionalAssets } from "../assets";
import { useCareerSession, useContentSet } from "../careers/career-session";
import { appContent } from "../content-set";
import {
	CoreErrorMessage,
	CoreRequestError,
	sessionLost,
	useCore,
	useCoreCommand,
	useCoreQuery,
	useOpenSession,
} from "../core";
import type { PlaybackClock } from "../match/playback";
import type { MatchSpeed } from "../settings/match-speed";
import { localizeChampions } from "./real-content";
import {
	type DraftLock,
	type SeriesRules,
	useSeriesFacts,
} from "./session-facts";

/**
 * Presentation-only stages that the core does not know about (plan 09, "Flujo").
 * - `side`: the two confirmed choices, until the user continues.
 * - `match`: the game being replayed (the core has already played it).
 * - `result`: the finished game's result, shown until the user continues.
 * - `roles`: the roles again, from the game plan and before the game is played (#1283).
 */
export type Presentation = "side" | "match" | "result" | "roles";

/** The plan chosen for a game, kept while the user changes the roles (#1283). */
interface PlanDraft {
	readonly game: number;
	readonly strategy: TeamStrategy;
}

/**
 * An AI ban or pick that the core has already made and the board is still
 * showing (#1010): the board keeps the view from before it and shows `hover`.
 */
interface AiTurnShow {
	readonly side: Side;
	readonly action: "ban" | "pick";
	/** The champion the AI hovers now, if any. */
	readonly hover: string | null;
	/** The position of its first fact: later facts are not shown yet. */
	readonly from: number;
}

/** What `decideAi` gives: the decision made, shown when the caller says. */
export interface AiDecided {
	readonly facts: readonly CoreFact[];
	show(hover: string | null): void;
	/** Applies its facts and shows the core's view again; only the first call counts. */
	reveal(): void;
}

/** What a career keeps of its series while its screen is away (#2239). */
interface SeriesProgress {
	/** The presentation stage it was left at, read when the screen opens. */
	readonly presentation: Presentation | null;
	readonly clock: PlaybackClock;
	/** The replay of `game` reached its end. */
	onEnded(game: number): void;
}

/** The user's series of a season (plan 31, U10): where it lives and how it is left. */
interface InSeason {
	/** The schedule id of the series, for its competition's records (#763). */
	readonly series: string;
	/** True in a career, whose files keep the records of each player (#764). */
	readonly career?: true;
	readonly progress?: SeriesProgress;
	/** The breadcrumb root, in place of «Draft rápido». */
	readonly crumb: string;
	/** The result screen's way out, in place of a new series. */
	readonly exit: string;
	onExit(): void;
}

interface DraftSession {
	timer: boolean;
	/** `null` until a series starts. */
	rules: SeriesRules | null;
	/** The team that actively chose a side, keyed by game. */
	sideChoosers: Readonly<Record<number, string>>;
	/** The team with first pick, keyed by game. */
	firstPickers: Readonly<Record<number, string>>;
	lock: DraftLock | null;
	/** The match speed of the series: the setting until the user changes it. */
	speed: MatchSpeed;
	setSpeed(speed: MatchSpeed): void;
	sessionId: number;
	/** The content set the setup offers and the series is played with. */
	content: ContentSet;
	/**
	 * Teams (name and coach) and the champion pool of `content`; with real
	 * content, champions carry their cached name in the UI language (R4).
	 */
	options: SeriesOptions;
	/** `null` until a series starts. */
	view: DraftView | null;
	/** The team the user plays; set by the setup screen when the series starts. */
	mine: string | null;
	setMine(team: string): void;
	/** The user handed the draft to the coach, until they take it back (plan 59). */
	coached: boolean;
	setCoached(coached: boolean): void;
	/** The coach plays this turn of the user: handed over, or already decided. */
	coachTurn: boolean;
	/** The rival or the coach has the turn: the app sends its command. */
	acts: boolean;
	/** Why the core refused that command, until it is tried again. */
	rejection: CoreError | null;
	retry(): void;
	/** Changes with each `retry`. */
	attempt: number;
	/** Forgets the last refusal, as a new try begins. */
	clearRejection(): void;
	/** False if the turn was already claimed or the core rejected the command. */
	send(kind: DraftCommandKind, payload: unknown): Promise<boolean>;
	/**
	 * The ban or pick of the AI, or of the coach in a turn of the user, decided
	 * by the core at once and held off the board until `reveal` (#1010). `null`
	 * if the turn is not a ban or pick or the core rejected it.
	 */
	decideAi(): Promise<AiDecided | null>;
	aiTurn: AiTurnShow | null;
	/** The plan chosen on the plan screen, which the match screen sends with `match.play`. */
	strategy: TeamStrategy | null;
	setStrategy(strategy: TeamStrategy | null): void;
	/** The plan being edited on the plan screen while the user is back on the roles (#1283). */
	planDraft: PlanDraft | null;
	setPlanDraft(draft: PlanDraft | null): void;
	presentation: Presentation | null;
	/** The stage to go on with, also while its map waits for the answer. */
	kept: Presentation | null;
	/** Shows a presentation stage over the core's phase; `null` goes back to it. */
	present(stage: Presentation | null): void;
	/** Throws the series away and starts over at the setup, with a fresh session. */
	restart(): void;
	/** Set when the series belongs to a season; `null` in the quick draft. */
	inSeason: InSeason | null;
}

/**
 * A command of the draft flow. A season session runs the same kinds with the
 * same schemas (plan 13, E4), so the quick-draft catalog types both.
 */
type DraftCommandKind = CommandRequest<"quick">["kind"];

const Context = createContext<DraftSession | null>(null);
// Apart from the session: its value changes with every fact, and a reader of
// only the content set (every champion portrait) must not re-render for that.
const ContentContext = createContext<ContentSet | null>(null);
// Teams and champions of a series: the draft flow and a read-only season
// series both offer them to the result screens.
const OptionsContext = createContext<SeriesOptions | null>(null);

/** The state of the quick-draft flow, for every sub-screen. */
export function useDraftSession() {
	const session = use(Context);
	if (!session) throw new Error("useDraftSession needs a DraftSessionProvider");
	return session;
}

/** Teams (name, coach and players) and champions of the series on screen. */
export function useSeriesOptions(): SeriesOptions {
	const options = use(OptionsContext);
	if (!options) throw new Error("useSeriesOptions needs a series provider");
	return options;
}

/** Who starts for a team, each in the position they play; `undefined` without the team or its provider. */
export const useLineup = (team: string | undefined) =>
	use(OptionsContext)?.teams.find(({ id }) => id === team)?.players;

/** The content set of a screen without a session, so its people have photos. */
export const DraftContentProvider = ({
	content,
	children,
}: {
	content: ContentSet;
	children: ReactNode;
}) => <ContentContext value={content}>{children}</ContentContext>;

/** The session's content set; fictional outside a session (e.g. a lone board column). */
export function useDraftContent(): ContentSet {
	return use(ContentContext) ?? "fictional";
}

export const teamName = (options: SeriesOptions, id: string) =>
	options.teams.find((team) => team.id === id)?.name ?? id;

export const playerProfile = (options: SeriesOptions, id: string) =>
	(options.playerNames ?? options.teams.flatMap((team) => team.players)).find(
		(player) => player.id === id,
	);

export const championLabel = (options: SeriesOptions, id: string) =>
	options.champions.find((champion) => champion.id === id)?.name ?? id;

/** What `draft.ai` takes: in the user's own turn, their coach acts (plan 59). */
export const aiPayload = (team: string, mine: string | null) =>
	team === mine ? { coach: true as const } : {};

const everyFact = () => true;
const noFact = () => false;

/** `series.options` of `content`; with real content, champions carry their cached name in the UI language (R4). */
function useShownOptions(sessionId: number, content: ContentSet) {
	const { i18n } = useTranslation();
	const catalog = useOptionalAssets()?.champions;
	const options = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "series.options",
			sessionId,
			params: { content },
		},
		{ affectedBy: noFact },
	);
	const shown = useMemo(
		() =>
			options.data && content === "real"
				? localizeChampions(options.data, catalog, i18n.language)
				: options.data,
		[options.data, content, catalog, i18n.language],
	);
	return { options, shown };
}

/** Why `SeriesContentProvider` shows an error instead of its children, if it does. */
export function useSeriesContentError(sessionId: number) {
	return useShownOptions(sessionId, useContentSet()).options.error;
}

interface SeasonSeries {
	/** The season's position: the series' commands follow its facts. */
	readonly position: { current: number };
	/** The facts of the series so far, from `series.started` on. */
	readonly facts: readonly CoreFact[];
	readonly mine: string;
	readonly inSeason: InSeason;
	/** Each batch of facts the series' commands return. */
	onFacts(facts: readonly CoreFact[]): void;
}

/** The last command the core refused, and the turn it was for. */
interface FailedCommand {
	readonly error: CoreRequestError;
	readonly kind: DraftCommandKind;
	readonly turn: DraftView | null;
}

/** Why the turn of the rival or the coach in `view` waits to be tried again. */
const refusalOf = (
	failed: FailedCommand | null,
	view: DraftView | null | undefined,
) =>
	failed?.kind === "draft.ai" && failed.turn && failed.turn === view
		? failed.error.error
		: null;

/** Handing the draft over during the rival's turn does not change it. */
const appActs = (
	view: DraftView | null | undefined,
	mine: string | null,
	coachTurn: boolean,
) => Boolean(mine && view?.turn && (view.turn.team !== mine || coachTurn));

function LoadedSession(props: {
	sessionId: number;
	content: ContentSet;
	onLost: () => void;
	season?: SeasonSeries;
	/** Only reads the content: no series, even if the session plays one. */
	browse?: boolean;
	children: ReactNode;
}) {
	const { sessionId, onLost, content, season, browse = false } = props;
	const { mutateAsync } = useCoreCommand("quick");
	const own = useRef(0);
	const position = season?.position ?? own;
	const {
		timer,
		rules,
		sideChoosers,
		firstPickers,
		lock,
		speed,
		setSpeed,
		applyFacts,
	} = useSeriesFacts();
	const claimedTurn = useRef<DraftView | null>(null);
	const [failed, setFailed] = useState<FailedCommand | null>(null);
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => setAttempt((made) => made + 1), []);
	const clearRejection = useCallback(() => setFailed(null), []);
	const [mine, setMine] = useState<string | null>(season?.mine ?? null);
	const resumed = useRef(season?.facts);
	useEffect(() => {
		if (resumed.current) applyFacts(resumed.current);
	}, [applyFacts]);
	const onFacts = season?.onFacts;
	const inSeason = season?.inSeason ?? null;
	const [coached, setCoached] = useState(false);
	const [chosen, setChosen] = useState(
		inSeason?.progress?.presentation ?? null,
	);
	// Left while the core played the map: its replay waits for the answer.
	const [awaitsMatch, setAwaitsMatch] = useState(chosen === "match");
	const present = useCallback((stage: Presentation | null) => {
		setAwaitsMatch(false);
		setChosen(stage);
	}, []);
	const [strategy, setStrategy] = useState<TeamStrategy | null>(null);
	const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
	const [held, setHeld] = useState<{
		view: DraftView;
		aiTurn: AiTurnShow | null;
	} | null>(null);

	const draft = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "draft.view", sessionId, params: {} },
		{ affectedBy: everyFact, enabled: !browse },
	);
	const view = browse ? { data: null, error: null } : draft;
	const presentation =
		awaitsMatch && view.data?.phase === "result" ? null : chosen;
	const { options, shown } = useShownOptions(sessionId, content);

	// With `hold`, the facts are applied later by the caller.
	const run = useCallback(
		async (
			kind: DraftCommandKind,
			payload: unknown,
			hold = false,
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		): Promise<readonly CoreFact[] | null> => {
			// A click and its deadline can race before the refreshed view arrives.
			const turn = view.data?.turn ? view.data : null;
			if (turn && claimedTurn.current === turn) return null;
			if (turn) claimedTurn.current = turn;
			try {
				// The screens build payloads from loose values; the core validates them.
				const command = {
					v: CONTRACT_VERSION,
					kind,
					sessionId,
					expectedPosition: position.current,
					payload,
				} as CommandRequest<"quick">;
				const result = await mutateAsync(command);
				position.current = result.position;
				if (!hold) applyFacts(result.facts);
				onFacts?.(result.facts);
				setFailed(null);
				return result.facts;
			} catch (caught) {
				if (claimedTurn.current === turn) claimedTurn.current = null;
				if (!(caught instanceof CoreRequestError)) throw caught;
				setFailed({ error: caught, kind, turn });
				if (sessionLost(caught)) onLost();
				return null;
			}
		},
		[mutateAsync, sessionId, onLost, view.data, applyFacts, position, onFacts],
	);
	const send = useCallback(
		async (kind: DraftCommandKind, payload: unknown) =>
			(await run(kind, payload)) !== null,
		[run],
	);

	const decideAi = useCallback(async (): Promise<AiDecided | null> => {
		const shown = view.data;
		const turn = shown?.turn;
		if (!shown || !turn || (turn.action !== "ban" && turn.action !== "pick"))
			return null;
		const { side, action } = turn;
		const from = position.current;
		// Held before the command: its facts refresh the view as they arrive.
		const show = (hover: string | null) =>
			setHeld({ view: shown, aiTurn: { side, action, hover, from } });
		show(null);
		const facts = await run("draft.ai", aiPayload(turn.team, mine), true);
		if (!facts) {
			setHeld(null);
			return null;
		}
		let revealed = false;
		return {
			facts,
			show,
			reveal() {
				if (revealed) return;
				revealed = true;
				applyFacts(facts);
				setHeld(null);
			},
		};
	}, [view.data, run, position, applyFacts, mine]);
	const shownView = held?.view ?? view.data;
	// A decision being shown is finished even if the user takes the draft back.
	const coachTurn =
		mine !== null &&
		shownView?.turn?.team === mine &&
		(coached || held !== null);
	const acts = appActs(shownView, mine, coachTurn);
	const refusal = refusalOf(failed, view.data);
	// Taken back, the refused turn is the user's: nothing to tell.
	const rejection = acts ? refusal : null;

	const value = useMemo(
		() =>
			shown && view.data !== undefined
				? {
						sessionId,
						content,
						options: shown,
						timer,
						rules,
						sideChoosers,
						firstPickers,
						lock,
						speed,
						setSpeed,
						view: shownView ?? null,
						aiTurn: held?.aiTurn ?? null,
						decideAi,
						mine,
						setMine,
						coached,
						setCoached,
						coachTurn,
						acts,
						rejection,
						retry,
						attempt,
						clearRejection,
						strategy,
						setStrategy,
						planDraft,
						setPlanDraft,
						send,
						presentation,
						kept: chosen,
						present,
						restart: onLost,
						inSeason,
					}
				: null,
		[
			sessionId,
			content,
			shown,
			view.data,
			held,
			shownView,
			decideAi,
			mine,
			coached,
			coachTurn,
			acts,
			rejection,
			retry,
			attempt,
			clearRejection,
			strategy,
			planDraft,
			send,
			presentation,
			chosen,
			present,
			onLost,
			timer,
			rules,
			sideChoosers,
			firstPickers,
			lock,
			speed,
			setSpeed,
			inSeason,
		],
	);

	const failure =
		options.error ?? view.error ?? (refusal ? null : failed?.error);
	return (
		<>
			{value && (
				<ContentContext value={content}>
					<OptionsContext value={value.options}>
						<Context value={value}>{props.children}</Context>
					</OptionsContext>
				</ContentContext>
			)}
			{failure && <CoreErrorMessage error={failure} />}
		</>
	);
}

/**
 * Opens a core session for the quick-draft flow and offers it to the
 * sub-screens. The session lives while the draft screen is mounted; if the core
 * loses it, a fresh one is opened and the flow starts over at the setup.
 */
export function DraftSessionProvider({ children }: { children: ReactNode }) {
	const core = useCore();
	const openSession = useOpenSession("quick");
	const [sessionId, setSessionId] = useState<number | null>(null);
	const [failure, setFailure] = useState<CoreRequestError | null>(null);
	const [reopen, setReopen] = useState(0);
	const content = appContent();

	useEffect(() => {
		let live = true;
		let openedId: number | undefined;
		const end = (id: number) => {
			// The IPC may already be gone if the window is closing.
			void core.end(id).catch(() => {});
		};
		void reopen;
		openSession().then(
			(id) => {
				if (!live) {
					end(id);
					return;
				}
				openedId = id;
				setSessionId(id);
			},
			(caught) => live && setFailure(caught as CoreRequestError),
		);
		return () => {
			live = false;
			if (openedId !== undefined) end(openedId);
		};
	}, [core, openSession, reopen]);

	const onLost = useCallback(() => {
		setSessionId(null);
		setReopen((count) => count + 1);
	}, []);

	if (failure) return <CoreErrorMessage error={failure} />;
	if (sessionId === null) return null;
	return (
		<LoadedSession
			key={sessionId}
			sessionId={sessionId}
			content={content}
			onLost={onLost}
		>
			{children}
		</LoadedSession>
	);
}

const keep = () => {};

/**
 * The session the content screens (Mercado, Campeones, Base de datos) read:
 * the career's inside one, which answers with its copy (plan 14, K2), and a
 * quick-draft session of their own outside.
 */
export function BrowseSessionProvider({ children }: { children: ReactNode }) {
	const career = useCareerSession();
	return career ? (
		<LoadedSession
			sessionId={career.session}
			content={career.content}
			onLost={keep}
			browse
		>
			{children}
		</LoadedSession>
	) : (
		<DraftSessionProvider>{children}</DraftSessionProvider>
	);
}

/**
 * Content set and series options for the result screens outside the draft
 * flow: a series of the season, read-only (plan 31, U5), on `sessionId`.
 */
export function SeriesContentProvider({
	sessionId,
	children,
}: {
	sessionId: number;
	children: ReactNode;
}) {
	const content = useContentSet();
	const { options, shown } = useShownOptions(sessionId, content);
	if (options.error) return <CoreErrorMessage error={options.error} />;
	if (!shown) return null;
	return (
		<ContentContext value={content}>
			<OptionsContext value={shown}>{children}</OptionsContext>
		</ContentContext>
	);
}

/** Draft-flow views that a new series of the user must not find cached. */
const SERIES_VIEWS = [
	"draft.view",
	"draft.advice",
	"match.plan",
	"match.preview",
	"match.view",
	"series.summary",
];

/** Drops the cached views of the last series, before a new one starts. */
export const resetSeriesViews = (client: QueryClient, sessionId: number) =>
	Promise.all(
		SERIES_VIEWS.map((kind) =>
			client.resetQueries({ queryKey: ["core", sessionId, kind] }),
		),
	);

/**
 * The draft flow on the user's series of a season (plan 31, U10): the series
 * was started with `season.playSeries`, so its commands and views go to the
 * season, and the result screen leaves it with `inSeason.onExit`.
 */
export function SeasonSeriesProvider({
	sessionId,
	onLost,
	children,
	...season
}: SeasonSeries & {
	sessionId: number;
	onLost: () => void;
	children: ReactNode;
}) {
	const content = useContentSet();
	return (
		<LoadedSession
			sessionId={sessionId}
			content={content}
			onLost={onLost}
			season={season}
		>
			{children}
		</LoadedSession>
	);
}
