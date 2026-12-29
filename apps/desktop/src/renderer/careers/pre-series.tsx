import { CONTRACT_VERSION, type MatchPreview } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import type { PendingSeries } from "../competition/advance";
import { useSeasonOverview, useTeamNames } from "../competition/season";
import { TeamForm } from "../competition/team/team-summary";
import { whereText } from "../competition/team/team-text";
import { CoreErrorMessage, type CoreRequestError, useCoreQuery } from "../core";
import {
	PressedPlayers,
	RivalCoach,
	useMatchPreview,
} from "../draft/match-preview";
import { SeriesContentProvider } from "../draft/session";
import { TeamCrest } from "../draft/team-crest";
import { WinProbability } from "../draft/win-probability";
import { useModalDialog } from "../modal-dialog";

// The pre-series (plan 14, S1): when the career stops at the user's series, a
// modal dialog with the rival, where it is played, its Bo and fearless, the
// form of both teams and the season's head-to-head. «Jugar el draft» plays it
// with the draft flow (S2); «Que lo juegue el coach» has the team's coach play
// it (S3). Closed, «Continuar» opens it again.

const never = () => false;
const careerFact = (fact: CoreFact) =>
	fact.type.startsWith("career.") || fact.type.startsWith("competition.");

export function PreSeries(props: {
	session: number;
	team: string;
	pending: PendingSeries;
	/** A command is on its way: both choices wait for its answer. */
	sending: boolean;
	error: CoreRequestError | null;
	onPlay: () => void;
	onDelegate: () => void;
	onClose: () => void;
}) {
	return (
		<SeriesContentProvider sessionId={props.session}>
			<Dialog {...props} />
		</SeriesContentProvider>
	);
}

/** On a big stage, who feels it the least and the most on each side. */
function Pressure({ preview: { stage, teams } }: { preview: MatchPreview }) {
	const { t } = useTranslation();
	const [own, rival] = teams;
	if (stage === "regular" || !own.experience || !rival.experience) return null;
	return (
		<>
			<PressedPlayers attribute="experience" players={own.experience} />
			<p className="max-w-[14ch] self-center text-balance text-center font-semibold text-[15px]">
				{t(`draft.preview.${stage}`)}
			</p>
			<PressedPlayers attribute="experience" players={rival.experience} />
		</>
	);
}

function Dialog({
	session,
	team,
	pending,
	sending,
	error,
	onPlay,
	onDelegate,
	onClose,
}: Parameters<typeof PreSeries>[0]) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const play = useRef<HTMLButtonElement>(null);
	const teamName = useTeamNames(session);
	const preview = useMatchPreview(session, { series: pending.series });
	const rival = pending.teams.find((id) => id !== team) ?? pending.teams[1];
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
	const profile = (id: string) =>
		({
			v: CONTRACT_VERSION,
			kind: "team.profile",
			sessionId: session,
			params: { team: id },
		}) as const;
	const mine = useCoreQuery(profile(team), { affectedBy: never });
	const theirs = useCoreQuery(profile(rival), { affectedBy: never });
	const headToHead = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.headToHead",
			sessionId: session,
			params: { opponent: rival },
		},
		{ affectedBy: never },
	);

	useModalDialog(dialog, { first: play });

	const next = career.data?.next;
	const season = overview.data;
	const failure =
		error ??
		career.error ??
		overview.error ??
		mine.error ??
		theirs.error ??
		preview.error ??
		headToHead.error;
	const place =
		next && season
			? [
					whereText(t, season, next),
					next.bestOf && t("competition.bracket.bestOf", { n: next.bestOf }),
					t(`career.preSeries.fearless.${next.fearless}`),
				]
					.filter(Boolean)
					.join(", ")
			: null;
	const record = headToHead.data;
	// The season's balance between them, once they have met.
	const met =
		record && record.series[0] + record.series[1] > 0
			? {
					wins: record.series[0],
					losses: record.series[1],
					gameWins: record.games[0],
					gameLosses: record.games[1],
				}
			: null;

	const side = (id: string, recent: typeof mine.data) => {
		const name = teamName(id);
		return (
			<div className="flex min-w-0 flex-col items-center gap-[clamp(8px,1.4vh,14px)] text-center">
				<TeamCrest
					id={id}
					name={name}
					className="h-[clamp(52px,8vh,76px)] w-[clamp(68px,10.5vh,100px)]"
				/>
				<span className="w-full truncate font-bold font-display text-[clamp(20px,3.2vh,30px)] leading-tight tracking-[-0.03em]">
					{name}
				</span>
				<div className="flex min-h-[1.6em] items-center gap-2 text-[15px]">
					<span className="text-[12px] text-muted uppercase tracking-[0.055em]">
						{t("competition.team.form")}
					</span>
					{recent && recent.recent.length > 0 ? (
						<TeamForm
							label={t("career.preSeries.form", { team: name })}
							series={recent.recent}
						/>
					) : (
						<span className="text-muted">{t("career.preSeries.noForm")}</span>
					)}
				</div>
			</div>
		);
	};

	return (
		<dialog
			ref={dialog}
			aria-label={t("career.preSeries.title", { team: teamName(rival) })}
			onCancel={(event) => {
				event.preventDefault();
				if (!sending) onClose();
			}}
			className="m-auto w-[min(92vw,760px)] max-w-none border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex flex-col gap-[clamp(14px,2.4vh,24px)] px-[clamp(20px,2.4vw,36px)] pt-[clamp(18px,3vh,30px)] pb-[clamp(16px,2.6vh,26px)]">
				<header className="text-center">
					<h2 className="font-semibold text-[13px] text-muted uppercase tracking-[0.055em]">
						{t("career.preSeries.label")}
					</h2>
					{place && <p className="mt-1.5 text-[15px]">{place}</p>}
				</header>
				<div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-[clamp(12px,2vw,28px)]">
					{side(team, mine.data)}
					<span className="self-center pb-[clamp(24px,4vh,40px)] text-[15px] text-muted">
						{t("career.home.versus")}
					</span>
					{side(rival, theirs.data)}
					{preview.data && <Pressure preview={preview.data} />}
				</div>
				{preview.data && (
					<p className="text-center">
						<RivalCoach coach={preview.data.coach} />
					</p>
				)}
				{record && (
					<p className="text-center text-[15px]">
						{met ? (
							<>
								<span aria-hidden="true">
									{t("career.preSeries.headToHead", met)}
								</span>
								<span className="sr-only">
									{t("career.preSeries.headToHeadSpoken", met)}
								</span>
							</>
						) : (
							t("career.preSeries.firstMeeting")
						)}
					</p>
				)}
				<WinProbability
					stacked
					sessionId={session}
					params={{ screen: "preview", series: pending.series }}
				/>
				{failure && <CoreErrorMessage error={failure} />}
			</div>
			<footer className="flex items-center gap-2 border-line border-t px-[clamp(20px,2.4vw,36px)] py-[clamp(12px,2vh,18px)]">
				<Button variant="secondary" disabled={sending} onClick={onClose}>
					{t("career.preSeries.close")}
				</Button>
				<span className="flex-1" />
				<Button variant="secondary" disabled={sending} onClick={onDelegate}>
					{t("career.preSeries.delegate")}
				</Button>
				<Button ref={play} disabled={sending} onClick={onPlay}>
					{t("career.preSeries.play")}
				</Button>
			</footer>
		</dialog>
	);
}
