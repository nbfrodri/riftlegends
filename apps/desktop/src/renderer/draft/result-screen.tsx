import { CONTRACT_VERSION, type SeriesSummary } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { RotateCcw } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	CoreErrorMessage,
	type CoreRequestError,
	useCoreQueries,
	useCoreQuery,
} from "../core";
import { teamsInOrder } from "../series-order";
import { CoachControl, pressOnce } from "./coach-control";
import { ResultCrest } from "./result-crest";
import { type GameResult, readGame } from "./result-data";
import { GameReport, Victory } from "./result-game";
import { SeriesBanner, SeriesReport } from "./result-series";
import { teamName, useDraftSession, useSeriesOptions } from "./session";
import type { SeriesRules } from "./session-facts";

const SERIES = "series";
type TabId = typeof SERIES | number;

const isGameFinished = (fact: { type: string }) =>
	fact.type === "game.finished";

function Tabs(props: {
	games: readonly GameResult[];
	selected: TabId;
	onSelect: (tab: TabId) => void;
}) {
	const { t } = useTranslation();
	const refs = useRef(new Map<TabId, HTMLButtonElement>());
	const tabs: TabId[] = [SERIES, ...props.games.map((g) => g.game)];

	const move = (event: KeyboardEvent, index: number) => {
		const next = {
			ArrowRight: (index + 1) % tabs.length,
			ArrowLeft: (index + tabs.length - 1) % tabs.length,
			Home: 0,
			End: tabs.length - 1,
		}[event.key];
		if (next === undefined) return;
		event.preventDefault();
		const tab = tabs[next] as TabId;
		props.onSelect(tab);
		refs.current.get(tab)?.focus();
	};

	return (
		<div
			role="tablist"
			aria-label={t("draft.result.tabs.name")}
			className="flex gap-1 border-line border-b pb-1"
		>
			{tabs.map((tab, index) => (
				<button
					key={tab}
					ref={(node) => {
						if (node) refs.current.set(tab, node);
						else refs.current.delete(tab);
					}}
					type="button"
					role="tab"
					id={`result-tab-${tab}`}
					aria-controls="result-panel"
					aria-selected={props.selected === tab}
					tabIndex={props.selected === tab ? 0 : -1}
					onClick={() => props.onSelect(tab)}
					onKeyDown={(event) => move(event, index)}
					className="press cursor-pointer rounded-control border border-transparent px-4 py-1.5 text-muted outline-offset-2 hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-action aria-selected:border-action aria-selected:bg-action/15 aria-selected:font-bold aria-selected:text-text"
				>
					{tab === SERIES
						? t("draft.result.tabs.series")
						: t("draft.result.tabs.map", { game: tab })}
				</button>
			))}
		</div>
	);
}

/** A finished series: its banner, then a tab for the whole series and one per map. */
export function SeriesResult(props: {
	games: readonly GameResult[];
	summary: SeriesSummary | undefined;
	/** Offered in the banner, next to the score. */
	action?: ReactNode;
	/** With it, the banner's score is segmented lanes (#986). */
	format?: SeriesRules["format"] | undefined;
	/** The two teams left to right, the user's first (#1499). */
	teams: readonly [string, string];
	/** The user's team, to tell each map from its side. */
	mine?: string | null | undefined;
	/** The series still in play, whose drafts the core can weigh. */
	sessionId?: number | undefined;
}) {
	const [selected, setSelected] = useState<TabId>(SERIES);
	if (props.games.length === 0) return null;

	const game = typeof selected === "number" ? props.games[selected - 1] : null;

	return (
		<>
			<SeriesBanner
				games={props.games}
				action={props.action}
				format={props.format}
				teams={props.teams}
			/>
			<div className="flex min-h-0 min-w-0 flex-[1_0_auto] flex-col gap-2 short:gap-1">
				<Tabs games={props.games} selected={selected} onSelect={setSelected} />
				<section
					role="tabpanel"
					id="result-panel"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA tabs pattern, the panel is the next stop after the tabs
					tabIndex={0}
					aria-labelledby={`result-tab-${selected}`}
					className="flex min-h-0 min-w-0 flex-[1_0_auto] flex-col"
				>
					{game ? (
						<GameReport
							game={game}
							summary={props.summary}
							showWinner
							leftTeam={props.teams[0]}
							mine={props.mine}
							sessionId={props.sessionId}
						/>
					) : (
						<SeriesReport
							games={props.games}
							summary={props.summary}
							onOpen={setSelected}
							teams={props.teams}
						/>
					)}
				</section>
			</div>
		</>
	);
}

function GameResultScreen(props: {
	game: GameResult;
	summary: SeriesSummary | undefined;
	teams: readonly [string, string];
}) {
	const { t } = useTranslation();
	const { sessionId, mine, present, coached } = useDraftSession();
	const next = useRef<HTMLButtonElement>(null);
	const options = useSeriesOptions();
	const { game } = props;
	const victory = t("draft.result.victory", {
		team: teamName(options, game.winner),
	});
	return (
		<>
			<Victory
				showLabel
				label={t("draft.result.tabs.map", { game: game.game })}
				title={victory}
				titleCrest={
					<span className="flex items-center gap-3">
						<ResultCrest
							team={game.winner}
							className="h-8 w-12"
							label={victory}
						/>
						{teamName(options, game.winner)}
					</span>
				}
				side={game.winner === game.blue ? "blue" : "red"}
			>
				<div className="flex items-center gap-3">
					{/* It goes when pressed: the focus passes to the next step. */}
					{coached && <CoachControl onTakeBack={() => next.current?.focus()} />}
					<Button ref={next} {...pressOnce(() => present(null))}>
						{t("draft.result.nextGame")}
					</Button>
				</div>
			</Victory>
			<GameReport
				game={game}
				summary={props.summary}
				showWinner={false}
				leftTeam={props.teams[0]}
				mine={mine}
				sessionId={sessionId}
			/>
		</>
	);
}

function LoadedResult(props: { played: number; over: boolean }) {
	const { t } = useTranslation();
	const { sessionId, restart, inSeason, rules, mine } = useDraftSession();
	const queries = useCoreQueries(
		Array.from({ length: props.played }, (_, i) => ({
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId,
			params: { game: i + 1 },
		})),
	);
	const summary = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "series.summary", sessionId, params: {} },
		{ affectedBy: isGameFinished },
	);

	const games = queries.map((q) => (q.data ? readGame(q.data) : null));
	const failure = (queries.find((q) => q.error)?.error ??
		summary.error) as CoreRequestError | null;
	if (failure) return <CoreErrorMessage error={failure} />;
	if (games.some((game) => !game)) return null;
	const played = games as GameResult[];
	const last = played.at(-1);
	if (!last) return null;
	const teams = teamsInOrder(rules?.teams ?? [last.blue, last.red], mine);
	return props.over ? (
		<SeriesResult
			games={played}
			summary={summary.data}
			format={rules?.format}
			teams={teams}
			mine={mine}
			sessionId={sessionId}
			action={
				inSeason ? (
					<Button onClick={inSeason.onExit}>{inSeason.exit}</Button>
				) : (
					<Button onClick={restart}>
						{t("draft.result.newSeries")}
						<RotateCcw aria-hidden="true" className="size-4" />
					</Button>
				)
			}
		/>
	) : (
		<GameResultScreen game={last} summary={summary.data} teams={teams} />
	);
}

/**
 * U9 and U10: the result of the game just played, and, once the series is
 * over, the whole series with a tab per map. Everything comes from
 * `match.view` and `series.summary`; nothing is simulated here.
 */
export function ResultScreen() {
	const { view } = useDraftSession();
	if (!view) return null;
	// After a game that does not end the series the core already points at the next one.
	const over = view.phase === "over";
	const played = over ? view.game : view.game - 1;
	if (played < 1) return null;
	return <LoadedResult key={view.game} played={played} over={over} />;
}
