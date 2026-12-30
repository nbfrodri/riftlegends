import {
	CONTRACT_VERSION,
	type competitionViews,
	type ScheduleView,
} from "@rift-legends/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { CoreFact } from "../../shared/bridge";
import { useContentSet } from "../careers/career-session";
import { appContent } from "../content-set";
import { CoreRequestError, useCore, useCoreQuery } from "../core";
import { dropSeasonQueries } from "./season-cache";

// The exhibition season of plan 31 (decision 1): an AI-only season created on
// the first visit to «Competición». It lives in its own core session for as
// long as the app runs, so leaving the section keeps its progress.

export type SeasonOverview = ReturnType<typeof competitionViews.overview.parse>;
export type CompetitionOverview = SeasonOverview["competitions"][number];

export interface SeasonHandle {
	readonly sessionId: number;
	/** Position of the next fact; only the advance loop sends commands. */
	readonly position: { current: number };
	/** The id of its career, if it is one: the same whenever it is opened. */
	readonly career?: string | undefined;
}

const exhibitionKey = ["competition", "exhibition"] as const;

/**
 * Opens the session and creates the exhibition season, once per app run;
 * not while `enabled` is false (a screen that reads another season).
 */
export function useExhibitionSeason(enabled = true) {
	const core = useCore();
	const client = useQueryClient();
	const content = appContent();
	const season = useQuery<SeasonHandle, CoreRequestError>({
		queryKey: [...exhibitionKey, content],
		gcTime: Number.POSITIVE_INFINITY,
		enabled,
		queryFn: async () => {
			const opened = await core.open("season");
			if (!opened.ok) throw new CoreRequestError(opened.error);
			const { sessionId } = opened;
			await client.resetQueries({ queryKey: ["core", sessionId] });
			const body = await core.query({
				v: CONTRACT_VERSION,
				kind: "season.exhibition",
				sessionId,
				params: { content },
			});
			if (!body.ok) throw new CoreRequestError(body.error);
			const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
			const created = await core.send({
				v: CONTRACT_VERSION,
				kind: "season.create",
				sessionId,
				expectedPosition: 0,
				payload: { ...(body.view as object), seed },
			});
			if (!created.ok) throw new CoreRequestError(created.error);
			return { sessionId, position: { current: created.position } };
		},
	});
	/** Throws the season away and creates a new one. */
	const restart = useCallback(async () => {
		const queryKey = [...exhibitionKey, content];
		const current = client.getQueryData<SeasonHandle>(queryKey);
		if (!current) return;
		await Promise.all([
			core.end(current.sessionId),
			client.resetQueries({ queryKey, exact: true }),
		]);
		dropSeasonQueries(client, current.sessionId);
	}, [client, core, content]);
	return { ...season, restart };
}

const seasonFact = (fact: CoreFact) =>
	fact.type.startsWith("competition.") || fact.type.startsWith("season.");
const noFact = () => false;

/** The day the season is at: in a career, the one without series it rests on. */
export const todayOf = ({ day, today }: SeasonOverview) => today ?? day;

export function useSeasonOverview(sessionId: number) {
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "season.overview", sessionId, params: {} },
		{ affectedBy: seasonFact },
	);
}

/**
 * How far a stage is: the matchday it is on, how many are over and how many it
 * has, numbered as its series are. A Swiss counts its rounds; a bracket has
 * neither, so its match days count.
 */
export interface Matchdays {
	readonly current: number;
	readonly finished: number;
	readonly total: number;
}

export interface SeasonSchedule {
	/** The next match day of each competition. */
	readonly nextDay: ReadonlyMap<string, number>;
	/** By `competition/stage`. */
	readonly matchdays: ReadonlyMap<string, Matchdays>;
}

export const stageKeyOf = (competition: string, stage: string) =>
	`${competition}/${stage}`;

/** How far `slots`, the series of one stage by day, are. */
export function matchdaysOf(slots: ScheduleView): Matchdays {
	const numbered = slots.flatMap(({ round, status }) =>
		round?.kind === "matchday" || round?.kind === "swiss"
			? [{ n: round.n ?? 0, status }]
			: [],
	);
	const units = numbered.length
		? numbered
		: slots.map(({ day, status }) => ({ n: day, status }));
	const all = new Set(units.map(({ n }) => n));
	const toPlay = new Set(
		units.flatMap(({ n, status }) => (status === "played" ? [] : n)),
	);
	const finished = all.size - toPlay.size;
	const started = numbered.flatMap(({ n, status }) =>
		status === "played" ? n : [],
	);
	return { current: Math.max(finished, ...started), finished, total: all.size };
}

/** The whole calendar, read again after each day, as match days per stage. */
export function useSeasonSchedule(sessionId: number): SeasonSchedule {
	const schedule = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.schedule",
			sessionId,
			params: {},
		},
		{ affectedBy: seasonFact },
	);
	return useMemo(() => {
		const nextDay = new Map<string, number>();
		const stages = new Map<string, ScheduleView[number][]>();
		for (const slot of schedule.data ?? []) {
			if (slot.status !== "played" && !nextDay.has(slot.competition))
				nextDay.set(slot.competition, slot.day);
			const key = stageKeyOf(slot.competition, slot.stage);
			stages.set(key, [...(stages.get(key) ?? []), slot]);
		}
		const matchdays = new Map(
			[...stages].map(([key, slots]) => [key, matchdaysOf(slots)]),
		);
		return { nextDay, matchdays };
	}, [schedule.data]);
}

/**
 * The content database (teams and players) of the season's session: the
 * career's copy inside a career (plan 14, K2).
 */
export function useContentDatabase(sessionId: number) {
	const content = useContentSet();
	return useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "content.database",
			sessionId,
			params: { content },
		},
		{ affectedBy: noFact },
	);
}

/** The content's teams by id, including their short names and leagues. */
export function useTeams(sessionId: number) {
	const database = useContentDatabase(sessionId);
	return useCallback(
		(id: string) => {
			const team = database.data?.teams.find((team) => team.id === id);
			return team
				? { name: team.name, short: team.short, league: team.league }
				: { name: id };
		},
		[database.data],
	);
}

/** Display names of the content's teams, by id. */
export function useTeamNames(sessionId: number) {
	const team = useTeams(sessionId);
	return useCallback((id: string) => team(id).name, [team]);
}
