import {
	CONTRACT_VERSION,
	type MatchPreview,
	type PreviewScore,
	type PreviewTeam,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	Ban,
	ChartBar,
	Crown,
	Dices,
	Flame,
	Hourglass,
	Layers,
	Scale,
	Shuffle,
	Split,
	Swords,
	Target,
	TrendingDown,
	TrendingUp,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../core";
import { levelOf } from "../level-scale";
import { useModalDialog } from "../modal-dialog";
import { useCoachLabel } from "./coach-label";

export function useMatchPreview(sessionId: number, series?: string) {
	return useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "match.preview",
			sessionId,
			params: series ? { series } : {},
		},
		{ affectedBy: () => false },
	).data;
}

const parts = {
	early: "draft.preview.early",
	mid: "draft.preview.mid",
	late: "draft.preview.late",
	lane: "draft.match.lane",
	jungle: "draft.roles.role.jungle",
	fight: "draft.match.kind.fight",
	objective: "draft.match.causeTag.objectiveControl",
	siege: "draft.match.kind.siege",
} as const;

function Extremes({
	team,
	attribute,
}: {
	team: PreviewTeam;
	attribute: "experience" | "resilience";
}) {
	const { t } = useTranslation();
	const pair = team[attribute];
	if (!pair) return null;
	const label = t("draft.preview.extremes", { team: team.name, ...pair });
	return (
		<Tooltip focusable content={label}>
			<span className="inline-flex min-w-0 items-center gap-1">
				<span className="sr-only">{label}</span>
				<TrendingUp aria-hidden="true" className="size-4 shrink-0 text-good" />
				<span aria-hidden="true" className="truncate">
					{pair.best}
				</span>
				<TrendingDown aria-hidden="true" className="size-4 shrink-0 text-bad" />
				<span aria-hidden="true" className="truncate">
					{pair.worst}
				</span>
			</span>
		</Tooltip>
	);
}

export function PreviewContext({
	data,
}: {
	data: MatchPreview | null | undefined;
}) {
	const { t } = useTranslation();
	if (!data) return null;
	const { teams, stage, adaptation } = data;
	const level = levelOf(adaptation?.rating ?? 0);
	const row = (key: "experience" | "resilience", text: string) => (
		<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
			<div className="flex min-w-0">
				<Extremes team={teams[0]} attribute={key} />
			</div>
			<strong>{text}</strong>
			<div className="flex min-w-0 justify-end">
				<Extremes team={teams[1]} attribute={key} />
			</div>
		</div>
	);
	return (
		<>
			{stage !== "regular" && row("experience", t(`draft.preview.${stage}`))}
			{teams.some((team) => team.resilience) &&
				row("resilience", t("draft.preview.slump"))}
			{adaptation && (
				<p className="text-center text-sm">
					{t("draft.preview.adaptation", {
						level: t(`draft.preview.${level === "mid" ? "midLevel" : level}`),
					})}
					{adaptation.contest &&
						` (${t(parts[adaptation.contest as keyof typeof parts])})`}
				</p>
			)}
		</>
	);
}

const styles = {
	balanced: Scale,
	meta: TrendingUp,
	comfort: Crown,
	counterpick: Swords,
	pocket: Dices,
	architect: Layers,
	early: Flame,
	scaling: Hourglass,
	flex: Shuffle,
	"star-ban": Target,
	"pool-drain": Ban,
	"side-lane": Split,
};

export function RivalCoach({ data }: { data: MatchPreview }) {
	const { t } = useTranslation();
	const { style, level, note } = useCoachLabel(data.coach);
	const Icon = styles[data.coach.personality];
	return (
		<Tooltip focusable heading={data.coach.name} content={note}>
			<span className="inline-flex items-center gap-2 text-sm">
				<Icon aria-hidden="true" className="size-4 text-action" />
				<span className="sr-only">{t("draft.coach.label")}</span>
				{data.coach.name}
				<strong>{style}</strong>
				{level}
			</span>
		</Tooltip>
	);
}

export function ProfileBars({ data }: { data: MatchPreview }) {
	const { t } = useTranslation();
	const [mine, theirs] = data.teams;
	const totals = data.rows.flatMap(({ own, rival }) => [
		own.total,
		rival.total,
	]);
	const peak = Math.max(1, ...totals.map(Math.abs));
	// Zero at half width keeps negative profiles comparable on the same scale.
	const width = (score: PreviewScore) => 50 + (50 * score.total) / peak;
	const strength = (score: PreviewScore) =>
		t(`draft.board.level.${levelOf(width(score))}`);
	const causes = (score: PreviewScore) =>
		score.causes
			.map(
				({ key, points }) =>
					`${points > 0 ? "+" : "−"} ${t(`draft.match.causeTag.${key}` as never)}`,
			)
			.join(", ");
	return (
		<div className="grid gap-3">
			<div className="flex justify-between gap-6 font-bold">
				<span className="truncate">{mine.name}</span>
				<span className="truncate">{theirs.name}</span>
			</div>
			{data.rows.map(({ part, own, rival }) => {
				const name = t(parts[part as keyof typeof parts]);
				const label = t("draft.preview.strength", {
					part: name,
					own: mine.name,
					rival: theirs.name,
					left: strength(own),
					right: strength(rival),
				});
				return (
					<Tooltip
						key={part}
						focusable
						heading={name}
						content={`${mine.name}: ${causes(own)}`}
						extra={`${theirs.name}: ${causes(rival)}`}
					>
						<div
							role="img"
							aria-label={label}
							className="grid grid-cols-[1fr_8rem_1fr] items-center text-center"
						>
							<div className="bg-surface">
								<div
									className="ml-auto h-2 bg-action"
									style={{ width: `${width(own)}%` }}
								/>
							</div>
							{name}
							<div className="bg-surface">
								<div
									className="h-2 bg-muted"
									style={{ width: `${width(rival)}%` }}
								/>
							</div>
						</div>
					</Tooltip>
				);
			})}
		</div>
	);
}

function ProfileDialog({
	data,
	close,
}: {
	data: MatchPreview;
	close: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	useModalDialog(dialog);
	return (
		<dialog
			ref={dialog}
			onCancel={close}
			aria-label={t("draft.preview.profile")}
			className="m-auto w-[min(90vw,760px)] border border-line bg-panel p-6 text-text backdrop:bg-black/65"
		>
			<div className="grid gap-4">
				<div className="text-center">
					<RivalCoach data={data} />
				</div>
				<PreviewContext data={data} />
				<ProfileBars data={data} />
				<Button className="justify-self-end" onClick={close}>
					{t("career.preSeries.close")}
				</Button>
			</div>
		</dialog>
	);
}

export function ProfileButton({ sessionId }: { sessionId: number }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const data = useMatchPreview(sessionId);
	if (!data?.rows.length) return null;
	return (
		<>
			<Button variant="secondary" onClick={() => setOpen(true)}>
				<ChartBar aria-hidden="true" className="size-4" />
				{t("draft.preview.profile")}
			</Button>
			{open && <ProfileDialog data={data} close={() => setOpen(false)} />}
		</>
	);
}
