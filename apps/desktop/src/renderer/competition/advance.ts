import {
	CONTRACT_VERSION,
	type competitionViews,
	type SeasonStop,
} from "@rift-legends/contracts";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { INITIAL_BATCH, nextBatch } from "../../shared/advance-batch";
import { CoreRequestError, useCore } from "../core";
import { mySeries } from "../settings/my-series";
import { wonPlaces } from "./extra-places";
import type { SeasonHandle, SeasonOverview } from "./season";
import { seenDrawsKey, seenStopsKey } from "./season-cache";

type ScheduleSlot = ReturnType<typeof competitionViews.schedule.parse>[number];

// «Jugar día», «Hasta fin de fase» and «Toda la temporada» (plan 31, U2): the
// renderer plays each day a few series at a time (`season.playDay` with
// `maxSeries`), so no request keeps the core busy for long and «Parar» takes
// effect after the current batch, while the core plays in its own process (E3).
// The user's series stops the advance, or with «Simular» in Settings the core
// plays it with the coaches and the advance goes on (plan 32, E5). In a
// career, «Continuar» plays until the next stop (plan 14, A1).

/**
 * `stop`: the career's «Continuar», until the next stop (plan 14, A1). `step`:
 * the career's «Un día» (#1074), one day, with a draw as a stop like `stop`.
 */
export type AdvanceMode = "day" | "stage" | "season" | "stop" | "step";

/**
 * Where a run stopped, in the order the screen shows them: a draw's ceremony,
 * a board verdict, a place at Worlds for the user's league (plan 12, D1), what
 * the players ask for (plan 17, R1 to R3), what of the market waits for the
 * user (plan 17, P8 and P9), the user's series and the end of the season
 * (plan 14, A1).
 * Without a club, the offers to answer and the end of the career (W2 and W3).
 */
export type AdvanceStop =
	| "draw"
	| "meeting"
	| "places"
	| "requests"
	| "market"
	| "series"
	| "offers"
	| "ended"
	| "end";

export interface StageTarget {
	readonly competition: string;
	readonly stage: string;
	readonly name?: SeasonOverview["competitions"][number]["stages"][number]["name"];
}

/** The user's series that stopped the advance (#482, `competition.seriesPending`). */
export interface PendingSeries {
	readonly series: string;
	readonly teams: readonly [string, string];
}

export interface AdvanceRun {
	readonly mode: AdvanceMode;
	readonly fromDay: number;
	/** The day after the last one it plays. */
	readonly toDay: number;
	/** The day being played. */
	readonly day: number;
	/** The stage «Hasta fin de fase» plays to the end. */
	readonly target: StageTarget | null;
}

/**
 * The stage «Hasta fin de fase» plays to the end: of the stages under way on
 * the next day (or, between stages, the next to start), the one that ends first.
 */
export function stageTarget(overview: SeasonOverview): StageTarget | null {
	const { day } = overview;
	if (day === null) return null;
	const open = overview.competitions.flatMap(({ id, stages }) =>
		stages
			.filter(({ status }) => status !== "finished")
			.map((stage) => ({ ...stage, competition: id })),
	);
	const started = open.filter(({ startDay }) => startDay <= day);
	const firstStart = Math.min(...open.map(({ startDay }) => startDay));
	const candidates = started.length
		? started
		: open.filter(({ startDay }) => startDay === firstStart);
	const [target] = candidates.sort((a, b) => a.endDay - b.endDay);
	return target
		? {
				competition: target.competition,
				stage: target.stage,
				...(target.name && { name: target.name }),
			}
		: null;
}

const finished = (overview: SeasonOverview, target: StageTarget) =>
	overview.competitions
		.find(({ id }) => id === target.competition)
		?.stages.find(({ stage }) => stage === target.stage)?.status === "finished";

/** The day after the last series of `target` or, without one, of the season. */
const endOf = (overview: SeasonOverview, target: StageTarget | null) =>
	1 +
	Math.max(
		...overview.competitions.flatMap(({ id, stages }) =>
			stages
				.filter(
					({ stage }) =>
						!target || (id === target.competition && stage === target.stage),
				)
				.map(({ endDay }) => endDay),
		),
	);

/** A draw `competition.draw` shows: the stage that owns it (plan 33). */
interface DrawRef {
	readonly competition: string;
	readonly stage: string;
}

/**
 * A draw by `year/competition/stage`: a career's next season repeats the
 * stages, and its draws are new (#1429).
 */
const drawKey = (
	{ year }: SeasonOverview,
	competition: string,
	stage: string,
) => `${year}/${competition}/${stage}`;

/** The draws already known, by `drawKey`. */
const readyDraws = (overview: SeasonOverview) =>
	new Map(
		overview.competitions.flatMap(({ id, draws }) =>
			draws
				.filter(({ status }) => status === "ready")
				.map(({ stage }) => [
					drawKey(overview, id, stage),
					{ competition: id, stage },
				]),
		),
	);

/**
 * The draws of a session that is new to the screen whose stages have already
 * started: a reopened career saw them before (plan 14, A1).
 */
const startedDraws = (overview: SeasonOverview) =>
	new Set(
		overview.competitions.flatMap(({ id, stages, draws }) =>
			draws
				.filter(
					({ status, stages: placed }) =>
						status === "ready" &&
						placed.every(
							(stage) =>
								stages.find((s) => s.stage === stage)?.status !== "pending",
						),
				)
				.map(({ stage }) => drawKey(overview, id, stage)),
		),
	);

/** The facts of a board verdict, which the career adds to the day's block. */
const isVerdict = ({ type }: { type: string }) =>
	type === "career.objectiveResolved";

/** A player of the user's asks for something (plan 17, #1618). */
const isRequest = ({ type }: { type: string }) => type === "player.requested";

/** The user's league has won an extra place at an event. */
const hasPlace = (overview: SeasonOverview) =>
	wonPlaces(overview)?.mine ?? false;

const stopKey = ({ kind, id }: SeasonStop) => `${kind}/${id}`;

/** What of the market stops a career today, by kind and id. */
const marketStops = ({ stops = [] }: SeasonOverview) =>
	new Set(stops.map(stopKey));

/** What of the market the day brings that is not in `known`. */
const newStops = ({ stops = [] }: SeasonOverview, known: ReadonlySet<string>) =>
	stops.filter((stop) => !known.has(stopKey(stop)));

const DAY_STOPS: ReadonlySet<SeasonStop["kind"]> = new Set([
	"opens",
	"due",
	"lastDay",
	"search",
]);

/** The career is over: its season plays no more (plan 14 §6, W3). */
const isCareerEnd = ({ type }: { type: string }) => type === "career.ended";

/** The kind of command the core waits for instead of the one it refused. */
const expectedCommand = ({ code, params }: CoreRequestError["error"]) =>
	code === "wrong-action" && "expected" in params ? params.expected : undefined;

/** Where the pending series is kept, when it must outlive the screen (U10). */
export interface PendingStore {
	readonly pending: PendingSeries | null;
	setPending(pending: PendingSeries | null): void;
}

const nowMs = () => performance.now();

export function useSeasonAdvance(
	season: SeasonHandle,
	store?: PendingStore,
	now = nowMs,
) {
	const core = useCore();
	const client = useQueryClient();
	// Observed so the cache keeps it for as long as the app runs.
	useQuery<ReadonlySet<string>>({
		queryKey: seenDrawsKey(season.sessionId),
		queryFn: skipToken,
		gcTime: Number.POSITIVE_INFINITY,
	});
	useQuery<ReadonlySet<string>>({
		queryKey: seenStopsKey(season.sessionId),
		queryFn: skipToken,
		gcTime: Number.POSITIVE_INFINITY,
	});
	const [run, setRun] = useState<AdvanceRun | null>(null);
	const [local, setLocal] = useState<PendingSeries | null>(null);
	const pending = store ? store.pending : local;
	const setPending = store ? store.setPending : setLocal;
	const [error, setError] = useState<CoreRequestError | null>(null);
	// From the click until the day state is known: the run, then the pending
	// series in the store, which can show up a moment after the run ends (#664).
	const [busy, setBusy] = useState(false);
	const stopped = useRef(false);
	// Ceremonies to open, in order, and the run to go on with after them.
	const [draws, setDraws] = useState<readonly DrawRef[]>([]);
	const resume = useRef<AdvanceRun | null>(null);
	// What of the market the last stop brought, until its dialog is closed.
	const [market, setMarket] = useState<readonly SeasonStop[]>([]);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const overview = useCallback(async () => {
		const result = await core.query({
			v: CONTRACT_VERSION,
			kind: "season.overview",
			sessionId: season.sessionId,
			params: {},
		});
		if (!result.ok) throw new CoreRequestError(result.error);
		return result.view as SeasonOverview;
	}, [core, season.sessionId]);

	/**
	 * Takes the stops of the market of today as told. Gives those only today
	 * brings and nothing had told yet: a new season starts on the day it opens,
	 * the user's own series can close a day, and so can a new club (P8).
	 */
	const holdMarket = useCallback(
		(current: SeasonOverview) => {
			const key = seenStopsKey(season.sessionId);
			const told = client.getQueryData<ReadonlySet<string>>(key) ?? new Set();
			client.setQueryData(key, marketStops(current));
			return newStops(current, told).filter(({ kind }) => DAY_STOPS.has(kind));
		},
		[client, season.sessionId],
	);

	/** Tells what a command has brought to the day, with no day played. */
	const tellMarket = useCallback(
		(current: SeasonOverview) => {
			const untold = holdMarket(current);
			if (untold.length) setMarket(untold);
		},
		[holdMarket],
	);

	/**
	 * The user's series a day waits for when `season.playDay` says so: a
	 * career reopened on that day, its other series already played (A1).
	 */
	const waitingSeries = useCallback(
		async (day: number): Promise<PendingSeries | null> => {
			const result = await core.query({
				v: CONTRACT_VERSION,
				kind: "competition.schedule",
				sessionId: season.sessionId,
				params: { fromDay: day, toDay: day },
			});
			if (!result.ok) throw new CoreRequestError(result.error);
			const slot = (result.view as ScheduleSlot[]).find(
				({ status }) => status === "ready",
			);
			const [a, b] = slot?.teams ?? [];
			return slot && a && b ? { series: slot.id, teams: [a, b] } : null;
		},
		[core, season.sessionId],
	);

	const play = useCallback(
		async (
			mode: AdvanceMode,
			resumed?: AdvanceRun,
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		): Promise<readonly AdvanceStop[]> => {
			stopped.current = false;
			setError(null);
			setBusy(true);
			let handedOff = false;
			try {
				let current = await overview();
				const fromDay = current.day;
				if (fromDay === null) return ["end"];
				const untold = holdMarket(current);
				if ((mode === "stop" || mode === "step") && untold.length) {
					setMarket(untold);
					return ["market"];
				}
				const before = marketStops(current);
				const brought = new Map<string, SeasonStop>();
				// After a ceremony the run keeps its mode, goal and last day (D4).
				const target = resumed
					? resumed.target
					: mode === "stage"
						? stageTarget(current)
						: null;
				const isOneDay = mode === "day" || mode === "step";
				const toDay = isOneDay ? fromDay + 1 : endOf(current, target);
				const plan = {
					mode,
					fromDay: resumed?.fromDay ?? fromDay,
					toDay,
					target,
				};
				setRun({ ...plan, day: fromDay });
				const seen =
					client.getQueryData<ReadonlySet<string>>(
						seenDrawsKey(season.sessionId),
					) ?? startedDraws(current);
				const known = new Map<string, DrawRef>();
				const unseen = () => {
					for (const [key, draw] of readyDraws(current))
						if (!seen.has(key)) known.set(key, draw);
				};
				// A draw known but never seen (First Stand's groups) opens before the first day.
				unseen();
				const opening = known.size > 0;
				let reason: "draw" | "other" = opening ? "draw" : "other";
				let meeting = false;
				const hadPlace = hasPlace(current);
				let places = false;
				let requests = false;
				let series = false;
				let offers = false;
				let ended = false;
				let maxSeries = INITIAL_BATCH;
				while (current.day !== null && !opening) {
					const started = now();
					const result = await core.send({
						v: CONTRACT_VERSION,
						kind: "season.playDay",
						sessionId: season.sessionId,
						expectedPosition: season.position.current,
						payload: { day: current.day, maxSeries },
					});
					let waiting: PendingSeries | null = null;
					if (result.ok) {
						season.position.current = result.position;
						if (mode === "stop" || mode === "step")
							maxSeries = nextBatch(result.facts, now() - started);
						meeting ||= result.facts.some(isVerdict);
						requests ||= result.facts.some(isRequest);
						ended = result.facts.some(isCareerEnd);
						const fact = result.facts.find(
							({ type }) => type === "competition.seriesPending",
						);
						if (fact)
							waiting = {
								series: fact.series as string,
								teams: fact.teams as [string, string],
							};
					} else {
						const expected = expectedCommand(result.error);
						if (expected === "career.acceptOffer") {
							offers = true;
							break;
						}
						if (expected === "season.playSeries")
							waiting = await waitingSeries(current.day);
						if (!waiting) throw new CoreRequestError(result.error);
					}
					const simulate = waiting && mySeries.get() === "simulate";
					if (waiting && simulate) {
						const simulated = await core.send({
							v: CONTRACT_VERSION,
							kind: "season.simulateSeries",
							sessionId: season.sessionId,
							expectedPosition: season.position.current,
							payload: { series: waiting.series },
						});
						if (!simulated.ok) throw new CoreRequestError(simulated.error);
						season.position.current = simulated.position;
						// A series left waiting before «Simular» was chosen is no longer.
						setPending(null);
						meeting ||= simulated.facts.some(isVerdict);
						requests ||= simulated.facts.some(isRequest);
					}
					const playing = current.day;
					current = await overview();
					places = !hadPlace && hasPlace(current);
					for (const stop of newStops(current, before))
						brought.set(stopKey(stop), stop);
					client.setQueryData(
						seenStopsKey(season.sessionId),
						marketStops(current),
					);
					if (!mounted.current) return [];
					// A tiebreaker makes its stage longer.
					const end = isOneDay ? toDay : endOf(current, target);
					const day = current.day ?? end;
					setRun((shown) => shown && { ...shown, day, toDay: end });
					unseen();
					if (waiting && !simulate) {
						setPending(waiting);
						handedOff = true;
						series = true;
						break;
					}
					// A day that is not closed yet goes on after «Parar»; the run ends at a batch.
					const closed = current.day !== playing;
					if (
						stopped.current ||
						ended ||
						(closed &&
							(mode === "day" ||
								mode === "step" ||
								(target && finished(current, target))))
					)
						break;
					// A draw known today stops the run once the day is closed (SV20).
					if (closed && known.size) {
						reason = "draw";
						break;
					}
					// So do the career's own news (A1).
					const news = meeting || places || requests || brought.size;
					if (closed && news && mode === "stop") break;
				}
				if (known.size) {
					// The run goes on after the ceremonies if only a draw stopped
					// it, except in a career, where the draw is a stop (A1).
					resume.current =
						reason === "draw" &&
						current.day !== null &&
						mode !== "stop" &&
						mode !== "step"
							? { ...plan, day: current.day }
							: null;
					if (resume.current) handedOff = true;
					client.setQueryData(
						seenDrawsKey(season.sessionId),
						new Set([...seen, ...known.keys()]),
					);
					setDraws((queued) => [...queued, ...known.values()]);
				}
				setMarket([...brought.values()]);
				const stops: AdvanceStop[] = [];
				if (known.size) stops.push("draw");
				if (meeting) stops.push("meeting");
				if (places) stops.push("places");
				if (requests) stops.push("requests");
				if (brought.size) stops.push("market");
				if (series) stops.push("series");
				if (offers) stops.push("offers");
				if (ended) stops.push("ended");
				if (current.day === null) stops.push("end");
				return stops;
			} catch (caught) {
				if (!(caught instanceof CoreRequestError)) throw caught;
				if (mounted.current) setError(caught);
				return [];
			} finally {
				if (mounted.current) {
					setRun(null);
					if (!handedOff) setBusy(false);
				}
			}
		},
		[
			client,
			core,
			holdMarket,
			now,
			overview,
			season,
			setPending,
			waitingSeries,
		],
	);

	const start = useCallback((mode: AdvanceMode) => play(mode), [play]);

	/** Closes the ceremony on screen; after the last one the run goes on (SV21). */
	const closeDraw = useCallback(() => {
		const rest = draws.slice(1);
		setDraws(rest);
		const next = resume.current;
		if (rest.length || !next) return;
		resume.current = null;
		void play(next.mode, next);
	}, [draws, play]);

	// The pending series is in the store: it keeps the advance disabled now.
	useEffect(() => {
		if (pending) setBusy(false);
	}, [pending]);

	const stop = useCallback(() => {
		stopped.current = true;
	}, []);

	useEffect(
		() => () => {
			stopped.current = true;
		},
		[],
	);

	return {
		run,
		pending,
		busy,
		error,
		start,
		stop,
		/** The draw whose ceremony the screen opens (plan 33, SV20). */
		draw: draws[0] ?? null,
		closeDraw,
		/** What of the market is new where it stopped (plan 17, P8 and P9). */
		market,
		tellMarket,
		closeMarket: useCallback(() => setMarket([]), []),
	};
}
