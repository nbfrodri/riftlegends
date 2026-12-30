import { useBlocker, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import type { SeasonHandle } from "../competition/season";
import { LeaveSeries } from "../draft/leave-series";
import {
	SeasonSeries,
	type SeriesOnScreen,
	type SeriesStep,
} from "../draft/season-series";
import type { useTournamentRun } from "./tournament-run";

/** Only the menu asks: Ajustes comes back with «Volver» (#2254). */
const toMenu = ({ next }: { next: { pathname: string } }) =>
	next.pathname === "/";

/**
 * The user's series in the draft flow, back to the hub at its result. Left
 * before that, the run keeps its step, and behind Ajustes the second of its
 * replay too: the core has already played the map the user is watching.
 */
export function MySeries({
	season,
	team,
	playing,
	update,
	onLost,
}: {
	season: SeasonHandle;
	team: string;
	playing: SeriesOnScreen;
	update: ReturnType<typeof useTournamentRun>["update"];
	onLost: () => void;
}) {
	const { t } = useTranslation();
	const { history } = useRouter();
	const [step, setStep] = useState<SeriesStep>();
	const clock = useRef(playing.second);
	const change = useCallback(
		(next: (current: SeriesOnScreen) => SeriesOnScreen | null) =>
			update((run) =>
				run.playing ? { ...run, playing: next(run.playing) } : run,
			),
		[update],
	);
	const onStep = useCallback(
		(next: SeriesStep) => {
			if (next.stage !== "match") clock.current = undefined;
			setStep(next);
			change((current) => ({ ...current, presentation: next.presentation }));
		},
		[change],
	);
	const onFacts = useCallback(
		(facts: readonly CoreFact[]) =>
			change((current) => ({
				...current,
				facts: [...current.facts, ...facts],
			})),
		[change],
	);
	const onExit = useCallback(() => change(() => null), [change]);
	useEffect(
		() => () => {
			const paused = history.location.pathname === "/ajustes";
			change((current) => ({
				...current,
				second: paused ? clock.current : undefined,
			}));
		},
		[history, change],
	);
	const leaving = useBlocker({
		shouldBlockFn: toMenu,
		disabled: !step || step.over,
		enableBeforeUnload: false,
		withResolver: true,
	});
	return (
		<>
			{leaving.status === "blocked" && step && (
				<LeaveSeries
					text="tournament.leave.unsaved"
					step={step}
					onClose={leaving.reset}
					onLeave={leaving.proceed}
				/>
			)}
			<SeasonSeries
				season={season}
				team={team}
				playing={playing}
				clock={clock}
				crumb={t("tournament.title")}
				exit={t("tournament.backToHub")}
				onStep={onStep}
				onFacts={onFacts}
				onExit={onExit}
				onLost={onLost}
			/>
		</>
	);
}
