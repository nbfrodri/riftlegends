import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { CoreFact } from "../../shared/bridge";
import { useOptionalAssets } from "../assets";
import type { SeasonHandle } from "../competition/season";
import type { PlaybackClock } from "../match/playback";
import { preloadSounds } from "../sound";
import { DraftFlow } from "./draft-screen";
import {
	type Presentation,
	SeasonSeriesProvider,
	useDraftSession,
} from "./session";
import { type DraftStage, stageOf } from "./stages";

// The user's series of a season, in a career (#2239) or a tournament (#2254):
// the draft flow, which tells its mode each step so the user can leave it and
// come back to the same one.

/** The user's series on screen: its id and the facts it has returned so far. */
export interface SeriesOnScreen {
	readonly series: string;
	readonly facts: readonly CoreFact[];
	/** What it was showing when the user left it. */
	readonly presentation?: Presentation | null;
	/** Back from Ajustes, the second its replay was at. */
	readonly second?: number | undefined;
}

/** Where the user is in the series, to say it and to go on there. */
export interface SeriesStep {
	readonly stage: Exclude<DraftStage, "setup">;
	/** The map it is about: watching one, the core already waits for the next. */
	readonly game: number;
	/** Decided, and the user has seen it: the season goes on. */
	readonly over: boolean;
	/** What to go on with if the user leaves now. */
	readonly presentation: Presentation | null;
}

/** The draft flow on a series of `season`, left with `onExit` at its result. */
export function SeasonSeries({
	season,
	team,
	playing,
	clock,
	career,
	crumb,
	exit,
	onStep,
	onFacts,
	onExit,
	onLost,
}: {
	season: SeasonHandle;
	team: string;
	playing: SeriesOnScreen;
	clock: PlaybackClock;
	career?: true;
	/** The breadcrumb root and the text of the way out. */
	crumb: string;
	exit: string;
	onStep: (step: SeriesStep) => void;
	onFacts: (facts: readonly CoreFact[]) => void;
	onExit: () => void;
	onLost: () => void;
}) {
	const sounds = useOptionalAssets()?.sounds;
	useEffect(() => preloadSounds(sounds), [sounds]);
	const [endedGame, setEndedGame] = useState<number>();
	const inSeason = useMemo(
		() => ({
			series: playing.series,
			...(career && { career }),
			progress: {
				presentation: playing.presentation ?? null,
				clock,
				onEnded: setEndedGame,
			},
			crumb,
			exit,
			onExit,
		}),
		[playing.series, playing.presentation, career, clock, crumb, exit, onExit],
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

/** Tells the mode each step of the series on screen. */
function StepReport({
	endedGame,
	onStep,
}: {
	/** The last map whose replay reached its end. */
	endedGame: number | undefined;
	onStep: (step: SeriesStep) => void;
}) {
	const { view, presentation, kept } = useDraftSession();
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
			presentation: kept,
		});
	}, [stage, phase, next, kept, endedGame, onStep]);
	return null;
}
