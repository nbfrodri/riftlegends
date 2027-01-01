import {
	type CareerFinances,
	type CareerOverview,
	CONTRACT_VERSION,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type RefObject,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { competitionName } from "../competition/names";
import type { SeasonHandle, SeasonOverview } from "../competition/season";
import { CoreRequestError, queryKeyOf, useCore } from "../core";
import { MeetingFans } from "../fans/meeting-fans";
import { useModalDialog } from "../modal-dialog";
import { percent, TrustMove } from "./board-trust";
import { financesQuery } from "./finances";
import { ObjectiveLogos } from "./objective-logos";
import { capitalize, objectiveGoal, objectiveScope } from "./objective-text";
import { SeasonBudget } from "./season-budget";
import { useSeasonCommand } from "./season-command";

// The board meeting (plan 14, O6): «Continuar» stops at it when the season
// starts, with the objectives, and after the board resolves any, with one
// sentence per verdict. Verdicts of the same day share one meeting. No fact
// records that it was seen: the session keeps it in the query cache, and a
// reopened career counts as seen what it had resolved or started before, but
// for what the user's series on screen decided (`series-mark`, #2239).

type Objective = CareerOverview["objectives"][number];

/** What a meeting says: the season's objectives, the new verdicts, or both. */
export interface Meeting {
	readonly year: number;
	/**
	 * At the start of the season, or of a new board: every objective, none if
	 * the season had decided them all; otherwise `null`.
	 */
	readonly start: readonly Objective[] | null;
	readonly verdicts: readonly Objective[];
	/**
	 * Whether the user goes on after the verdicts, or why the board sacks them
	 * (plan 14 §6, U1); `null` without verdicts or with the option off.
	 */
	readonly fate:
		| "kept"
		| NonNullable<CareerOverview["sacked"]>["reason"]
		| null;
}

/** What this session has already shown of the season of `year`. */
export interface Seen {
	readonly year: number;
	readonly team: string;
	readonly start: boolean;
	readonly verdicts: readonly string[];
}

export const heldMeetingsKey = (session: number) => ["careerBoard", session];

const started = (season: SeasonOverview) =>
	season.competitions.some(({ status }) => status !== "pending");

const resolved = (career: CareerOverview) =>
	career.objectives.filter(({ status }) => status !== "pending");

/** At session open, the start and the verdicts before it are past meetings. */
const seenAtOpen = (career: CareerOverview, season: SeasonOverview): Seen => ({
	year: career.year,
	team: career.team,
	start: started(season),
	verdicts: resolved(career).map(({ id }) => id),
});

/**
 * A season after the one seen has shown nothing yet (#1429), nor has the board
 * of a new club, whose objectives can share their ids with the last one's.
 */
const seenOf = (seen: Seen, career: CareerOverview): Seen =>
	seen.year === career.year && seen.team === career.team
		? seen
		: {
				year: career.year,
				team: career.team,
				start: false,
				verdicts: [],
			};

const fateOf = ({ board, sacked }: CareerOverview): Meeting["fate"] =>
	sacked ? sacked.reason : board ? "kept" : null;

/** The meeting the career owes, if any, and what is seen once it is held. */
function dueMeeting(
	stored: Seen | undefined,
	career: CareerOverview,
	season: SeasonOverview,
): { seen: Seen; meeting: Meeting | null } {
	const { year, team } = career;
	const seen = stored ? seenOf(stored, career) : seenAtOpen(career, season);
	// A new board speaks on arrival, also in the middle of a season (C7).
	const arrived = stored !== undefined && stored.team !== team;
	const start =
		!seen.start &&
		// A user without a club has no board to hear.
		!career.sacked &&
		(arrived || (!started(season) && career.objectives.length > 0));
	const verdicts = resolved(career).filter(
		({ id }) => !seen.verdicts.includes(id),
	);
	return {
		seen: {
			year,
			team,
			start: true,
			verdicts: [...seen.verdicts, ...verdicts.map(({ id }) => id)],
		},
		meeting:
			start || verdicts.length
				? {
						year,
						start: start ? career.objectives : null,
						verdicts,
						fate: verdicts.length ? fateOf(career) : null,
					}
				: null,
	};
}

export function useBoardMeeting(
	session: number,
	career: CareerOverview | null | undefined,
	season: SeasonOverview | undefined,
) {
	const core = useCore();
	const client = useQueryClient();
	const key = heldMeetingsKey(session);
	// Observed so the cache keeps it while the career's session lives.
	useQuery<Seen>({
		queryKey: key,
		queryFn: skipToken,
		gcTime: Number.POSITIVE_INFINITY,
	});
	const [meeting, setMeeting] = useState<Meeting | null>(null);
	const [error, setError] = useState<CoreRequestError | null>(null);

	useEffect(() => {
		if (career && season && !client.getQueryData(heldMeetingsKey(session)))
			client.setQueryData(heldMeetingsKey(session), seenAtOpen(career, season));
	}, [client, session, career, season]);

	const ask = useCallback(
		async <View,>(
			kind: "career.overview" | "season.overview" | "career.finances",
		) => {
			const result = await core.query({
				v: CONTRACT_VERSION,
				kind,
				sessionId: session,
				params: {},
			});
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.view as View;
		},
		[core, session],
	);

	/** Opens the meeting the career owes, if any, and says whether it did. */
	const open = useCallback(async () => {
		setError(null);
		try {
			const [now, overview] = await Promise.all([
				ask<CareerOverview | null>("career.overview"),
				ask<SeasonOverview>("season.overview"),
			]);
			if (!now) return false;
			const due = dueMeeting(
				client.getQueryData<Seen>(heldMeetingsKey(session)),
				now,
				overview,
			);
			// The budget is there when the dialog opens, which then keeps its size.
			if (due.meeting?.start)
				client.setQueryData(
					queryKeyOf(financesQuery(session)),
					await ask<CareerFinances | null>("career.finances"),
				);
			client.setQueryData<Seen>(heldMeetingsKey(session), due.seen);
			if (!due.meeting) return false;
			setMeeting(due.meeting);
			return true;
		} catch (caught) {
			if (!(caught instanceof CoreRequestError)) throw caught;
			setError(caught);
			return false;
		}
	}, [ask, client, session]);

	/** The season's start once more, asked for on Inicio. */
	const reopen = useCallback(
		({ year, objectives }: CareerOverview) =>
			setMeeting({ year, start: objectives, verdicts: [], fate: null }),
		[],
	);

	const close = useCallback(() => setMeeting(null), []);
	return { meeting, error, open, reopen, close };
}

export function BoardMeeting({
	meeting,
	season,
	teamName,
	fallback,
	onClose,
}: {
	meeting: Meeting;
	season: SeasonHandle;
	teamName: (id: string) => string;
	/** Takes the focus when what opened the dialog is gone. */
	fallback: RefObject<HTMLElement | null>;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const title = useId();
	const body = useId();
	const start = useId();
	// The budget is read on its own: its figures are too many to hear at once.
	const described = [
		meeting.verdicts.length > 0 && body,
		meeting.start && start,
	]
		.filter(Boolean)
		.join(" ");
	const command = useSeasonCommand(season);

	useModalDialog(dialog, { first: button, fallback });

	const goal = (objective: Objective) =>
		objectiveGoal(t, i18n.language, objective);

	/** «acabar entre los cuatro primeros en LCK Winter Split. Acabasteis…» */
	const verdict = (objective: Objective) => {
		const what =
			objective.kind === "placement"
				? t("career.meeting.placementGoal", {
						goal: goal(objective),
						scope: objectiveScope(t, objective),
					})
				: t("career.meeting.qualifyGoal", { goal: goal(objective) });
		const how =
			objective.kind === "placement"
				? objective.placement &&
					t("career.meeting.placement", { n: objective.placement })
				: objective.qualified &&
					t("career.meeting.qualified", {
						event: competitionName(t, objective.qualified),
					});
		return how ? `${what} ${how}` : what;
	};

	return (
		<dialog
			ref={dialog}
			aria-labelledby={title}
			aria-describedby={described}
			onCancel={(event) => {
				event.preventDefault();
				if (!command.sending) onClose();
			}}
			className={cn(
				"m-auto max-w-none border border-line bg-panel p-0 text-text backdrop:bg-black/65",
				meeting.start ? "w-[min(92vw,1080px)]" : "w-[min(92vw,640px)]",
			)}
		>
			<div className="flex flex-col gap-[clamp(14px,2.4vh,24px)] px-[clamp(20px,2.4vw,36px)] pt-[clamp(18px,3vh,30px)] pb-[clamp(16px,2.6vh,26px)]">
				<h2
					id={title}
					className="text-center font-semibold text-[13px] text-muted uppercase tracking-[0.055em]"
				>
					{t("career.meeting.title")}
				</h2>
				{meeting.verdicts.length > 0 && (
					<div id={body} className="grid gap-[clamp(12px,2vh,20px)]">
						{meeting.verdicts.map((objective) => (
							<p
								key={objective.id}
								className="flex items-start gap-3 font-display text-[clamp(18px,2.6vh,23px)] leading-snug tracking-[-0.02em]"
							>
								<ObjectiveLogos objective={objective} />
								<span>
									<b
										className={cn(
											"font-bold",
											objective.status === "met" ? "text-good" : "text-bad",
										)}
									>
										{t(
											objective.status === "met"
												? "career.meeting.met"
												: "career.meeting.missed",
										)}
									</b>{" "}
									{verdict(objective)} <HowItWent objective={objective} />
								</span>
							</p>
						))}
						{meeting.fate && <Fate fate={meeting.fate} />}
					</div>
				)}
				{meeting.start && <MeetingFans session={season.sessionId} />}
				{meeting.start && (
					<div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-[clamp(20px,2.4vw,32px)]">
						<StartObjectives
							id={start}
							year={meeting.year}
							objectives={meeting.start}
						/>
						<SeasonBudget
							session={season.sessionId}
							command={command}
							teamName={teamName}
						/>
					</div>
				)}
			</div>
			<footer className="flex justify-end border-line border-t px-[clamp(20px,2.4vw,36px)] py-[clamp(12px,2vh,18px)]">
				<Button ref={button} disabled={command.sending} onClick={onClose}>
					{t("career.meeting.close")}
				</Button>
			</footer>
		</dialog>
	);
}

/** How near a verdict was and what it moved the trust (#2236). */
function HowItWent({ objective }: { objective: Objective }) {
	const { t } = useTranslation();
	const { moved } = objective;
	const grade = objective.kind === "placement" ? objective.grade : undefined;
	if (!grade && moved === undefined) return null;
	return (
		<span className="mt-1 flex flex-wrap gap-x-4 font-sans text-[15px] text-muted tracking-normal">
			{grade && <span>{t(`career.home.grade.${grade}`)} </span>}
			{moved !== undefined && (
				<span>
					{percent(moved) ? (
						<>
							{t("career.meeting.trust")}: <TrustMove moved={percent(moved)} />
						</>
					) : (
						t("career.meeting.trustSame")
					)}
				</span>
			)}
		</span>
	);
}

/** What the board asks for this season. */
function StartObjectives({
	id,
	year,
	objectives,
}: {
	id: string;
	year: number;
	objectives: readonly Objective[];
}) {
	const { t, i18n } = useTranslation();
	return (
		<section
			id={id}
			className="grid content-start gap-[clamp(10px,1.6vh,16px)]"
		>
			<h3 className="font-bold font-display text-[clamp(18px,2.6vh,23px)] leading-tight tracking-[-0.03em]">
				{t("career.meeting.start", { year })}
			</h3>
			{objectives.length ? (
				<ul className="grid bg-surface">
					{objectives.map((objective) => (
						<li
							key={objective.id}
							className="flex items-center gap-2.5 border-panel border-b px-4 py-[clamp(8px,1.4vh,12px)] text-[15px] leading-tight last:border-b-0"
						>
							<ObjectiveLogos objective={objective} />
							<span className="min-w-0">
								<span className="block font-semibold">
									{capitalize(objectiveGoal(t, i18n.language, objective))}
								</span>
								<span className="block text-[13px] text-muted">
									{objective.kind === "placement"
										? objectiveScope(t, objective)
										: t("career.home.season")}
								</span>
								{objective.inherited && (
									<span className="block text-[13px] text-muted">
										{t("career.objectives.inherited")}
									</span>
								)}
							</span>
						</li>
					))}
				</ul>
			) : (
				<p className="text-[15px]">{t("career.objectives.none")}</p>
			)}
		</section>
	);
}

/** «Seguirás en el cargo.» or the sacking and its reason. */
function Fate({ fate }: { fate: NonNullable<Meeting["fate"]> }) {
	const { t } = useTranslation();
	if (fate === "kept")
		return <p className="text-[15px]">{t("career.meeting.kept")}</p>;
	return (
		<div className="grid gap-1.5 bg-surface px-4 py-[clamp(10px,1.8vh,16px)]">
			<p className="font-bold font-display text-[clamp(18px,2.6vh,23px)] text-bad leading-snug tracking-[-0.02em]">
				{t("career.meeting.sacked")}
			</p>
			<p className="text-[15px]">{t(`career.meeting.reason.${fate}`)}</p>
		</div>
	);
}
