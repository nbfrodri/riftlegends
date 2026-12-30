import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useOptionalAssets } from "../assets";
import type { SeasonHandle } from "../competition/season";
import { CoreRequestError, useCore } from "../core";
import { DraftFlow } from "../draft/draft-screen";
import {
	type Presentation,
	SeasonSeriesProvider,
	useDraftSession,
} from "../draft/session";
import { type DraftStage, stageOf } from "../draft/stages";
import type { PlaybackClock } from "../match/playback";
import { preloadSounds } from "../sound";
import { markedSeries, markSeries } from "./series-mark";

// The user's series in the career (plan 14, S2): played with the draft flow
// inside the career's layout until the user leaves its result. The
// series and its facts so far live in the query cache while the session
// does; a reopened career reads them from the core (`season.seriesInPlay`),
// so the draft goes on at the same step, and `series-mark` keeps what it does
// not know: the replay or the result on screen (#2239).

/** The user's series on screen: its id and the facts it has returned so far. */
export interface SeriesInPlay {
	readonly series: string;
	readonly facts: readonly CoreFact[];
	/** What it was showing when the user left it. */
	readonly presentation?: Presentation | null;
	/** Back from Ajustes, the second its replay was at. */
	readonly second?: number | undefined;
}

/** Where the user is in the series, for the sidebar and to go on there. */
export interface SeriesStep {
	readonly stage: Exclude<DraftStage, "setup">;
	/** The map it is about: watching one, the core already waits for the next. */
	readonly game: number;
	/** Decided, and the user has seen it: the career goes on. */
	readonly over: boolean;
	readonly presentation: Presentation | null;
}

const playingKey = (sessionId: number) => ["careerPlaying", sessionId];

/** The series the career plays now, if any, and how to change it. */
export function usePlayingSeries({
	sessionId,
	career,
	position,
}: SeasonHandle) {
	const core = useCore();
	const client = useQueryClient();
	const playing = useQuery<SeriesInPlay | null, CoreRequestError>({
		queryKey: playingKey(sessionId),
		gcTime: Number.POSITIVE_INFINITY,
		queryFn: async () => {
			const result = await core.query({
				v: CONTRACT_VERSION,
				kind: "season.seriesInPlay",
				sessionId,
				params: {},
			});
			if (!result.ok) throw new CoreRequestError(result.error);
			const inPlay = result.view as SeriesInPlay | null;
			const mark = career && markedSeries(career, position.current);
			if (!mark) return inPlay;
			const { series, started, presentation } = mark;
			return { ...(inPlay ?? { series, facts: [started] }), presentation };
		},
	});
	const set = useCallback(
		(change: (current: SeriesInPlay | null) => SeriesInPlay | null) =>
			client.setQueryData<SeriesInPlay | null>(
				playingKey(sessionId),
				(current) => change(current ?? null),
			),
		[client, sessionId],
	);
	const shown = useRef<Presentation | null>(null);
	const mark = useCallback(() => {
		if (!career) return;
		const now = client.getQueryData<SeriesInPlay | null>(playingKey(sessionId));
		const started = now?.facts.find(({ type }) => type === "series.started");
		markSeries(
			career,
			now && started && shown.current
				? {
						position: position.current,
						series: now.series,
						started,
						presentation: shown.current,
					}
				: undefined,
		);
	}, [client, sessionId, career, position]);
	const show = useCallback(
		(presentation: Presentation | null) => {
			shown.current = presentation;
			mark();
		},
		[mark],
	);
	const addFacts = useCallback(
		(facts: readonly CoreFact[]) => {
			set(
				(current) =>
					current && { ...current, facts: [...current.facts, ...facts] },
			);
			mark();
		},
		[set, mark],
	);
	return {
		/** Keeps what the series shows now, for a career opened again. */
		show,
		/** Adds the facts of a command, also if they arrive once it was left. */
		addFacts,
		/** Keeps where it is while Ajustes takes its place. */
		pause: (second: number | undefined) =>
			set(
				(current) =>
					current && { ...current, presentation: shown.current, second },
			),
		data: playing.data,
		error: playing.error,
		isPending: playing.isPending,
		set,
	};
}

/** The draft flow on the career's series; its result goes back to Inicio. */
export function CareerSeries({
	season,
	team,
	playing,
	clock,
	onStep,
	onFacts,
	onExit,
	onLost,
}: {
	season: SeasonHandle;
	team: string;
	playing: SeriesInPlay;
	clock: PlaybackClock;
	onStep: (step: SeriesStep) => void;
	onFacts: (facts: readonly CoreFact[]) => void;
	onExit: () => void;
	onLost: () => void;
}) {
	const { t } = useTranslation();
	const sounds = useOptionalAssets()?.sounds;
	useEffect(() => preloadSounds(sounds), [sounds]);
	const [endedGame, setEndedGame] = useState<number>();
	const inSeason = useMemo(
		() => ({
			series: playing.series,
			career: true as const,
			progress: {
				presentation: playing.presentation ?? null,
				clock,
				onEnded: setEndedGame,
			},
			crumb: t("menu.career"),
			exit: t("career.preSeries.backHome"),
			onExit,
		}),
		[playing.series, playing.presentation, clock, t, onExit],
	);
	return (
		<SeasonSeriesProvider
			sessionId={season.sessionId}
			position={season.position}
			facts={playing.facts}
			mine={team}
			inSeason={inSeason}
			onFacts={onFacts}
			onLost={onLost}
		>
			<StepReport endedGame={endedGame} onStep={onStep} />
			<DraftFlow />
		</SeasonSeriesProvider>
	);
}

/** Tells the career's layout each step of the series on screen. */
function StepReport({
	endedGame,
	onStep,
}: {
	/** The last map whose replay reached its end. */
	endedGame: number | undefined;
	onStep: (step: SeriesStep) => void;
}) {
	const { view, presentation } = useDraftSession();
	const stage = stageOf(view, presentation);
	const phase = view?.phase;
	const next = view?.game;
	useLayoutEffect(() => {
		if (!next || stage === "setup") return;
		const watched = stage === "match" || stage === "result";
		onStep({
			stage,
			game: watched && phase === "side" ? next - 1 : next,
			over:
				phase === "over" &&
				(stage === "result" || (stage === "match" && endedGame === next)),
			presentation,
		});
	}, [stage, phase, next, presentation, endedGame, onStep]);
	return null;
}
