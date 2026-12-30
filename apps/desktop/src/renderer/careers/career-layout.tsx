import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { seasonDate } from "@rift-legends/contracts/age";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
	type RefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import {
	careerRoutes,
	SeasonScopeProvider,
} from "../competition/active-season";
import {
	type PendingSeries,
	type PendingStore,
	useSeasonAdvance,
} from "../competition/advance";
import { StageDrawCeremony } from "../competition/draw/stage-draw-ceremony";
import {
	type SeasonHandle,
	type SeasonOverview,
	todayOf,
	useSeasonOverview,
} from "../competition/season";
import {
	CoreErrorMessage,
	CoreRequestError,
	rosterFact,
	useCore,
	useCoreQuery,
} from "../core";
import { LeaveSeries } from "../draft/leave-series";
import type { SeriesStep } from "../draft/season-series";
import { resetSeriesViews } from "../draft/session";
import { draftTimer } from "../settings/draft-timer";
import { mySeries } from "../settings/my-series";
import { BoardMeeting, useBoardMeeting } from "./board-meeting";
import { useCareerEntered } from "./career-entry";
import { CareerSeries, usePlayingSeries } from "./career-series";
import { CareerSessionProvider } from "./career-session";
import { CareerSidebar } from "./career-sidebar";
import { useCareerSeason, useLeaveCareer } from "./careers";
import { MarketStop } from "./market-stop/market-stop";
import { useShortSquad } from "./market-stop/short-squad";
import { OpenMeetingProvider } from "./meeting-button";
import {
	OffersDialog,
	OpenOffersProvider,
	useOffers,
	useWaitingMail,
} from "./offers";
import { PreSeries } from "./pre-series";
import { useSeasonCommand } from "./season-command";
import { useWonPlace, WonPlaceDialog } from "./won-place";

// The `/carrera` layout (plan 14, #813): the career's sidebar and, below it,
// its screens, which read the season of the session «Abrir», «Continuar» or
// «Empezar» loaded (K1) and count ages from the career's date (K3).
// «Continuar» in the sidebar plays the career to its next stop (#815): a
// draw, then a board meeting (#817), a place won at Worlds (#2034), what of the
// market waits for the user (#1743), then the user's series.

/** The board's facts and the season's results change the career's home. */
const careerFact = (fact: CoreFact) =>
	fact.type.startsWith("career.") || fact.type.startsWith("competition.");

/**
 * The user's series the career waits for, kept while its session lives:
 * Ajustes and back find it waiting (A1).
 */
function usePendingStore(sessionId: number): PendingStore {
	const client = useQueryClient();
	const key = useMemo(() => ["careerPending", sessionId], [sessionId]);
	const pending =
		useQuery<PendingSeries | null>({
			queryKey: key,
			queryFn: skipToken,
			gcTime: Number.POSITIVE_INFINITY,
		}).data ?? null;
	return useMemo(
		() => ({
			pending,
			setPending: (next) => client.setQueryData(key, next),
		}),
		[client, key, pending],
	);
}

/**
 * The career's date: the day it rests on, the next one it plays or, once the
 * season is over, its last day. Day 0 is the 1st of January of the season year
 * (plan 12), and its offseason starts before.
 */
function careerDate(overview: SeasonOverview) {
	const { year, competitions } = overview;
	const last = Math.max(
		0,
		...competitions.flatMap(({ stages }) => stages.map((s) => s.endDay)),
	);
	return seasonDate(year, todayOf(overview) ?? last);
}

export function CareerLayout({ session }: { session: number }) {
	const season = useCareerSeason(session);
	return season ? <Career session={session} season={season} /> : null;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function Career({
	session,
	season,
}: {
	session: number;
	season: SeasonHandle;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const core = useCore();
	const client = useQueryClient();
	const pendingStore = usePendingStore(session);
	const advance = useSeasonAdvance(season, pendingStore);
	const playing = usePlayingSeries(season);
	const { set: setPlaying, show: showSeries } = playing;
	const [step, setStep] = useState<SeriesStep>();
	const [leaving, setLeaving] = useState(false);
	const clock = useRef(playing.data?.second);
	const onStep = useCallback(
		(next: SeriesStep) => {
			if (next.stage !== "match") clock.current = undefined;
			setStep(next);
			showSeries(next.presentation);
		},
		[showSeries],
	);
	// The pre-series of the pending series, and the command it sent (S1).
	const [preSeries, setPreSeries] = useState(false);
	const [sending, setSending] = useState(false);
	const [refused, setRefused] = useState<CoreRequestError | null>(null);
	// The next season's preseason, which «Continuar» opens at the final stop.
	const nextSeason = useSeasonCommand(season);
	const overview = useSeasonOverview(session);
	const career = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: careerFact },
	);
	// The career's own copy of the content (plan 13, P6).
	const database = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "content.database",
			sessionId: session,
			params: {},
		},
		{ affectedBy: rosterFact },
	);
	const board = useBoardMeeting(session, career.data, overview.data);
	const place = useWonPlace(session, overview.data);
	const offers = useOffers(session);
	const mail = useWaitingMail(session);
	const [offersOpen, setOffersOpen] = useState(false);
	/** Of the screen that opened the offers, if it has one. */
	const [offersFallback, setOffersFallback] =
		useState<RefObject<HTMLElement | null>>();
	// The user's series was just played, with the draft or by the coach: back
	// on Inicio, a verdict it gave opens its meeting at once (O6, user's
	// decision of 02-12).
	const [owed, setOwed] = useState(false);
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	// The section the user left the decided series for (#2239): what waits for
	// Inicio opens there too.
	const [landing, setLanding] = useState<string | null>(null);
	const section = useRef(pathname);
	useEffect(() => {
		if (section.current === pathname) return;
		section.current = pathname;
		if (pathname !== landing) setLanding(null);
	}, [pathname, landing]);
	const home = pathname === "/carrera" || pathname === landing;
	const meetingDue = owed && home;
	// From the click of «Continuar» until all it opens is known: nothing else
	// starts or opens meanwhile. The ref also stops a click before the render.
	const going = useRef(false);
	const [continuing, setContinuing] = useState(false);
	const continueButton = useRef<HTMLButtonElement>(null);
	const { open: openMeeting } = board;
	useEffect(() => {
		// Owed until it is known: nothing opens before it (`placeShown`).
		if (meetingDue) void openMeeting().finally(() => setOwed(false));
	}, [meetingDue, openMeeting]);
	const leave = useLeaveCareer(session);
	const inPlay = playing.data ?? null;
	const undecided = inPlay !== null && !step?.over;
	const today = overview.data && careerDate(overview.data);
	const waitingMail = mail.data?.length;
	const { keepBefore } = playing;
	// Its last map changes the career before the user has watched it.
	const before = undecided ? inPlay.before : undefined;
	const captures = undecided && !before && !!career.data;
	useEffect(() => {
		if (captures && today && waitingMail !== undefined)
			keepBefore({ date: today, mail: waitingMail });
	}, [captures, today, waitingMail, keepBefore]);
	const date = before?.date ?? today;
	const teamId = career.data?.team;
	const sacked = !undecided && career.data?.sacked !== undefined;
	const mine = sacked ? undefined : teamId;
	const scope = useMemo(
		() => ({ season, routes: careerRoutes, mine }),
		[season, mine],
	);
	const teamName = (id: string) =>
		database.data?.teams.find((entry) => entry.id === id)?.name ?? id;
	const team = sacked ? null : teamId && { id: teamId, name: teamName(teamId) };
	const error =
		overview.error ??
		career.error ??
		advance.error ??
		board.error ??
		playing.error ??
		offers.error ??
		nextSeason.error;
	// With «Simular», a series left waiting goes to the coach (A3).
	const simulate =
		useSyncExternalStore(mySeries.subscribe, () => mySeries.get()) ===
		"simulate";
	const rival = simulate
		? undefined
		: advance.pending?.teams.find((id) => id !== teamId);
	// Inicio takes the loading screen away; an error or a series in play
	// shows instead of it (#1490).
	useCareerEntered(
		!!error || (!!date && !!career.data && !playing.isPending && !!inPlay),
	);
	const short = useShortSquad(overview.data);
	const seriesPage = pathname.startsWith("/carrera/serie/") ? pathname : null;
	const onScreen = inPlay?.series ?? seriesPage;
	const watching = onScreen ? `${season.career}/${onScreen}` : null;
	const locked = undecided ? t("career.continue.playing") : null;
	const blocked =
		locked ?? (career.data?.ended ? t("career.continue.ended") : short);
	// A sacked user answers every offer before the wait goes on (W2).
	const mustAnswer = sacked && !!offers.data?.length;
	const waiting = rival
		? t("career.continue.pending", { team: teamName(rival) })
		: mustAnswer
			? t("career.offers.mustAnswer")
			: null;
	const busy =
		meetingDue ||
		continuing ||
		advance.busy ||
		nextSeason.sending ||
		advance.draw !== null ||
		board.meeting !== null;
	const canAnswer = !busy && !advance.run && !career.data?.ended;
	const openOffers = useMemo(
		() =>
			canAnswer
				? (fallback?: RefObject<HTMLElement | null>) => {
						setOffersFallback(fallback);
						setOffersOpen(true);
					}
				: null,
		[canAnswer],
	);

	// Not while a meeting is open: its button takes the focus back.
	const { reopen } = board;
	const playingDays = advance.run !== null || continuing || nextSeason.sending;
	const reopenMeeting = useMemo(() => {
		const now = career.data;
		return now && !playingDays ? () => reopen(now) : null;
	}, [career.data, playingDays, reopen]);

	/**
	 * Plays to the next stop, or only today's series with `step`; any but a draw shows the career's home (A1). The
	 * user's series opens its pre-series, also when it was already waiting. A
	 * meeting the board owes comes first: the season's start, or a verdict of
	 * the user's own series (O6). At the final stop it opens the next year's
	 * preseason (#1429).
	 */
	async function onContinue(mode: "stop" | "step" = "stop") {
		if (rival) {
			setPreSeries(true);
			return;
		}
		if (await board.open()) {
			await navigate({ to: "/carrera" });
			return;
		}
		if (mustAnswer) {
			setOffersOpen(true);
			return;
		}
		if (overview.data?.day === null) {
			await openNextSeason();
			return;
		}
		const stops = await advance.start(mode);
		const meeting = await board.open();
		if (meeting || stops.some((stop) => stop !== "draw"))
			await navigate({ to: "/carrera" });
		if (stops.includes("series")) setPreSeries(true);
		if (stops.includes("offers")) setOffersOpen(true);
	}

	// After the draw and the meeting of the same day, before the pre-series.
	const placeShown =
		home && !owed && !playingDays && !inPlay && !advance.draw && !board.meeting
			? place.won
			: undefined;

	// «Continuar» is off, so it cannot tell why: it is told at once, also to
	// whoever has just taken a club or opened the career there (P9).
	const { market, tellMarket, closeMarket } = advance;
	const resting = home && !playingDays && !inPlay ? overview.data : undefined;
	useEffect(() => {
		if (short && resting) tellMarket(resting);
	}, [short, resting, tellMarket]);
	const marketShown =
		market.length > 0 &&
		resting &&
		!owed &&
		!advance.draw &&
		!board.meeting &&
		!place.won
			? resting
			: undefined;

	/** One «Continuar» or «Un día» at a time. */
	async function proceed(mode?: "step") {
		if (going.current) return;
		going.current = true;
		setContinuing(true);
		setLanding(null);
		try {
			if (inPlay) closeSeries();
			// Won in the user's own series, whose result is still on screen.
			if (place.won) {
				if (inPlay) setOwed(true);
				await navigate({ to: "/carrera" });
			} else await onContinue(mode);
		} finally {
			going.current = false;
			setContinuing(false);
		}
	}

	/** The next year's season and its board meeting, on Inicio (P3). */
	async function openNextSeason() {
		const facts = await nextSeason.send({
			kind: "career.nextSeason",
			payload: {},
		});
		if (!facts) return;
		await board.open();
		await navigate({ to: "/carrera" });
		if (sacked && facts.some(({ type }) => type === "career.offerReceived"))
			setOffersOpen(true);
	}

	/** The new club's board says what it asks for, on Inicio (C7). */
	async function onAccepted() {
		setOffersOpen(false);
		await board.open();
		await navigate({ to: "/carrera" });
	}

	/** Sends the pre-series' choice once; a refusal stays in the dialog. */
	async function choose(kind: "season.playSeries" | "season.simulateSeries") {
		const pending = advance.pending;
		if (!pending || sending) return;
		setSending(true);
		setRefused(null);
		try {
			const result = await core.send({
				v: CONTRACT_VERSION,
				kind,
				sessionId: session,
				expectedPosition: season.position.current,
				payload:
					kind === "season.playSeries"
						? { series: pending.series, timer: draftTimer.get().enabled }
						: { series: pending.series },
			});
			if (!result.ok) {
				setRefused(new CoreRequestError(result.error));
				return;
			}
			season.position.current = result.position;
			if (kind === "season.playSeries") {
				await resetSeriesViews(client, session);
				playing.set(() => ({ series: pending.series, facts: result.facts }));
			}
			pendingStore.setPending(null);
			setPreSeries(false);
			if (kind === "season.simulateSeries") setOwed(true);
			if (kind === "season.simulateSeries")
				await navigate({
					to: "/carrera/serie/$series",
					params: { series: pending.series },
				});
		} finally {
			setSending(false);
		}
	}

	const closeSeries = useCallback(() => {
		showSeries(null);
		setPlaying(() => null);
		setStep(undefined);
	}, [showSeries, setPlaying]);
	const onSeriesExit = useCallback(() => {
		closeSeries();
		setOwed(true);
		void navigate({ to: "/carrera" });
	}, [closeSeries, navigate]);
	/** A section, free once the series is decided, leaves it like its button. */
	function onSection(path: string) {
		setLanding(inPlay ? path : null);
		if (!inPlay) return;
		closeSeries();
		setOwed(true);
	}
	function onMainMenu() {
		// Without a step, as when its draft cannot be read, there is no question.
		if (locked && step) setLeaving(true);
		else void leave();
	}

	return (
		<div className="flex h-full min-h-0">
			<CareerSidebar
				team={team === "" ? undefined : team}
				date={date}
				mail={before?.mail ?? waitingMail ?? 0}
				advance={
					overview.data && {
						running: advance.run !== null,
						blocked,
						waiting,
						busy,
						button: continueButton,
						onContinue: () => void proceed(),
						onDay: () => void proceed("step"),
						onStop: advance.stop,
					}
				}
				locked={locked}
				watching={watching}
				onSection={onSection}
				onSettings={() => playing.pause(clock.current)}
				onMainMenu={onMainMenu}
			/>
			{leaving && step && (
				<LeaveSeries
					text="career.leave.saved"
					step={step}
					onClose={() => setLeaving(false)}
					onLeave={() => void leave()}
				/>
			)}
			<div className="min-h-0 min-w-0 flex-1 overflow-auto">
				{error && (
					<div className="p-[clamp(14px,1.35vw,28px)]">
						<CoreErrorMessage error={error} />
					</div>
				)}
				{date && overview.data && career.data && (
					<CareerSessionProvider
						session={session}
						date={date}
						year={overview.data.year}
						content={career.data.content}
					>
						<SeasonScopeProvider scope={scope}>
							{/* One dialog at a time: draw, meeting, place, market, pre-series (A1). */}
							{board.meeting && !advance.draw && (
								<BoardMeeting
									meeting={board.meeting}
									season={season}
									teamName={teamName}
									fallback={continueButton}
									onClose={board.close}
								/>
							)}
							{placeShown && (
								<WonPlaceDialog
									places={placeShown}
									teamName={teamName}
									fallback={continueButton}
									onClose={place.close}
								/>
							)}
							{marketShown && teamId && database.data && (
								<MarketStop
									session={session}
									team={teamId}
									teamName={teamName}
									content={database.data}
									season={marketShown}
									news={market}
									fallback={continueButton}
									onClose={closeMarket}
								/>
							)}
							{preSeries &&
								!place.won &&
								!market.length &&
								advance.pending &&
								teamId &&
								!advance.draw &&
								!board.meeting && (
									<PreSeries
										session={session}
										team={teamId}
										pending={advance.pending}
										sending={sending}
										error={refused}
										onPlay={() => void choose("season.playSeries")}
										onDelegate={() => void choose("season.simulateSeries")}
										onClose={() => {
											setPreSeries(false);
											setRefused(null);
										}}
									/>
								)}
							{offersOpen &&
								!advance.draw &&
								!board.meeting &&
								!!offers.data?.length && (
									<OffersDialog
										season={season}
										career={career.data}
										offers={offers.data}
										fallback={offersFallback ?? continueButton}
										onAccepted={() => void onAccepted()}
										onClose={() => {
											setOffersOpen(false);
											setOffersFallback(undefined);
										}}
									/>
								)}
							{/* The ceremony reads the career's content (K2). */}
							{advance.draw && (
								<StageDrawCeremony
									key={`${advance.draw.competition}/${advance.draw.stage}`}
									sessionId={session}
									competition={advance.draw.competition}
									stage={advance.draw.stage}
									end="close"
									onClose={advance.closeDraw}
								/>
							)}
							{inPlay && teamId ? (
								<CareerSeries
									season={season}
									team={teamId}
									playing={inPlay}
									clock={clock}
									onStep={onStep}
									onFacts={playing.addFacts}
									onExit={onSeriesExit}
									onLost={() => void leave()}
								/>
							) : (
								!playing.isPending && (
									<OpenOffersProvider value={openOffers}>
										<OpenMeetingProvider value={reopenMeeting}>
											<Outlet />
										</OpenMeetingProvider>
									</OpenOffersProvider>
								)
							)}
						</SeasonScopeProvider>
					</CareerSessionProvider>
				)}
			</div>
		</div>
	);
}
