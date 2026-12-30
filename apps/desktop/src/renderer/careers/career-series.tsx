import { CONTRACT_VERSION, type ScheduleView } from "@rift-legends/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import type { SeasonHandle } from "../competition/season";
import { CoreRequestError, useCore } from "../core";
import { SeasonSeries, type SeriesOnScreen } from "../draft/season-series";
import type { Presentation } from "../draft/session";
import { heldMeetingsKey, type Seen } from "./board-meeting";
import {
	type BeforeSeries,
	markedSeries,
	markSeries,
	type SeriesMark,
} from "./series-mark";
import { toldPlacesKey } from "./won-place";

// The user's series in the career (plan 14, S2): played with the draft flow
// inside the career's layout until the user leaves its result. The
// series and its facts so far live in the query cache while the session
// does; a reopened career reads them from the core (`season.seriesInPlay`),
// so the draft goes on at the same step, and `series-mark` keeps what it does
// not know: the replay or the result on screen (#2239).

/** The career's series on screen, and the career as it was before it. */
export interface SeriesInPlay extends SeriesOnScreen {
	/** What the career shows and has told until the user sees it decided. */
	readonly before?: BeforeSeries | undefined;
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
	/** Whether the mark is of the series in play or, with none, the last played. */
	const isLastSeries = async (
		{ series }: SeriesMark,
		inPlay: SeriesInPlay | null,
	) => {
		if (inPlay) return inPlay.series === series;
		const result = await core.query({
			v: CONTRACT_VERSION,
			kind: "competition.schedule",
			sessionId,
			params: {},
		});
		if (!result.ok) throw new CoreRequestError(result.error);
		const played = (result.view as ScheduleView).filter(
			({ status }) => status === "played",
		);
		const marked = played.find(({ id }) => id === series);
		return !!marked && played.every(({ day }) => day <= marked.day);
	};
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
			if (!career) return inPlay;
			const mark = markedSeries(career, position.current);
			if (!mark || !(await isLastSeries(mark, inPlay))) {
				markSeries(career, undefined);
				return inPlay;
			}
			const { series, started, presentation, before } = mark;
			if (before) {
				client.setQueryData(heldMeetingsKey(sessionId), before.meetings);
				client.setQueryData(toldPlacesKey(sessionId), before.places);
			}
			return {
				...(inPlay ?? { series, facts: [started] }),
				presentation,
				before,
			};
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
	/** Until its screen tells, what it was left at. */
	const shown = useRef<Presentation | null>(undefined);
	const mark = useCallback(() => {
		if (!career) return;
		const now = client.getQueryData<SeriesInPlay | null>(playingKey(sessionId));
		const started = now?.facts.find(({ type }) => type === "series.started");
		const presentation =
			shown.current === undefined ? now?.presentation : shown.current;
		markSeries(
			career,
			now && started && presentation
				? {
						position: position.current,
						series: now.series,
						started,
						presentation,
						before: now.before,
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
	/** Keeps the career as it is before the series, from its first screen. */
	const keepBefore = useCallback(
		({ date, mail }: Pick<BeforeSeries, "date" | "mail">) => {
			const meetings = client.getQueryData<Seen>(heldMeetingsKey(sessionId));
			const places = client.getQueryData<readonly string[]>(
				toldPlacesKey(sessionId),
			);
			if (!meetings || !places) return;
			set(
				(current) =>
					current && { ...current, before: { date, mail, meetings, places } },
			);
			mark();
		},
		[client, sessionId, set, mark],
	);
	return {
		keepBefore,
		/** Keeps what the series shows now, for a career opened again. */
		show,
		/** Adds the facts of a command, also if they arrive once it was left. */
		addFacts,
		/** Keeps where it is while Ajustes takes its place. */
		pause: (second: number | undefined) =>
			set(
				(current) =>
					current && {
						...current,
						second,
						...(shown.current !== undefined && {
							presentation: shown.current,
						}),
					},
			),
		data: playing.data,
		error: playing.error,
		isPending: playing.isPending,
		set,
	};
}

/** The draft flow on the career's series; its result goes back to Inicio. */
export function CareerSeries(
	props: Omit<ComponentProps<typeof SeasonSeries>, "career" | "crumb" | "exit">,
) {
	const { t } = useTranslation();
	return (
		<SeasonSeries
			{...props}
			career
			crumb={t("menu.career")}
			exit={t("career.preSeries.backHome")}
		/>
	);
}
