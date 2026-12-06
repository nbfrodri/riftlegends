import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useOptionalAssets } from "../assets";
import type { SeasonHandle } from "../competition/season";
import { CoreRequestError, useCore } from "../core";
import { DraftFlow } from "../draft/draft-screen";
import { SeasonSeriesProvider } from "../draft/session";
import { preloadSounds } from "../sound";

// The user's series in the career (plan 14, S2): played with the draft flow
// inside the career's layout until its result says «Volver a Inicio». The
// series and its facts so far live in the query cache while the session
// does; a reopened career reads them from the core (`season.seriesInPlay`),
// so the draft goes on at the same step.

/** The user's series on screen: its id and the facts it has returned so far. */
export interface SeriesInPlay {
	readonly series: string;
	readonly facts: readonly CoreFact[];
}

const playingKey = (sessionId: number) => ["careerPlaying", sessionId];

/** The series the career plays now, if any, and how to change it. */
export function usePlayingSeries(sessionId: number) {
	const core = useCore();
	const client = useQueryClient();
	const playing = useQuery<SeriesInPlay | null, CoreRequestError>({
		queryKey: playingKey(sessionId),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
		queryFn: async () => {
			const result = await core.query({
				v: CONTRACT_VERSION,
				kind: "season.seriesInPlay",
				sessionId,
				params: {},
			});
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.view as SeriesInPlay | null;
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
	return {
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
	onFacts,
	onExit,
	onLost,
}: {
	season: SeasonHandle;
	team: string;
	playing: SeriesInPlay;
	onFacts: (facts: readonly CoreFact[]) => void;
	onExit: () => void;
	onLost: () => void;
}) {
	const { t } = useTranslation();
	const sounds = useOptionalAssets()?.sounds;
	useEffect(() => preloadSounds(sounds), [sounds]);
	const inSeason = useMemo(
		() => ({
			series: playing.series,
			career: true as const,
			crumb: t("menu.career"),
			exit: t("career.preSeries.backHome"),
			onExit,
		}),
		[playing.series, t, onExit],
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
			<DraftFlow />
		</SeasonSeriesProvider>
	);
}
