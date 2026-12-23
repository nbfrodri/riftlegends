import type {
	CareerBackup,
	CareerHealth,
	CareerStatus,
} from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { type CareerShown, useCareerEntry } from "./career-entry";
import { useCareerBackups, useCareerHealth, useRestoreBackup } from "./careers";
import { Fact, formatGameDate, formatMoment } from "./fact";

// «Copias» (plan 28, B4 and B5): the copies of a career it may restore, each
// with its game date and when it was saved. «Restaurar» asks first and says
// whether it can be undone, once the host has read the career (#1948); the
// career then goes back to the copy. While it is restored nothing else in the
// dialog acts (#1830), and the loading screen takes its place (#1978): a
// refusal brings it back to say why.

/** What each safety copy is; every other copy is a monthly one. */
const kinds: Record<
	string,
	"careers.backups.safety" | "careers.backups.migrate"
> = {
	safety: "careers.backups.safety",
	"safety-migrate": "careers.backups.migrate",
};

/** What becomes of the current career: only a sound one is kept (#1549). */
const outcomes = {
	ok: "careers.backups.confirm.description",
	"too-new": "careers.backups.confirm.description.too-new",
	damaged: "careers.backups.confirm.description.damaged",
} as const satisfies Record<CareerHealth, string>;

function BackupRow({
	backup,
	health,
	disabled,
	restore,
}: {
	backup: CareerBackup;
	/** How the restore would find the current career. */
	health: ReturnType<typeof useCareerHealth>;
	disabled: boolean;
	restore: () => void;
}) {
	const { t, i18n } = useTranslation();
	const date = formatGameDate(i18n.language, backup.gameDate);
	// An earlier opening's answer promises nothing while it is read again.
	const current = health.isFetching ? undefined : health.data;
	return (
		<li
			aria-label={date}
			className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border border-line bg-canvas px-3 py-1.5"
		>
			<div className="min-w-0">
				<p className="font-semibold">
					{t(kinds[backup.copy] ?? "careers.backups.month")}
				</p>
				<dl className="mt-0.5 grid grid-cols-2 gap-4">
					<Fact name={t("careers.gameDate")} value={date} />
					<Fact
						name={t("careers.backups.saved")}
						value={formatMoment(i18n.language, backup.savedAt)}
					/>
				</dl>
			</div>
			<AlertDialog>
				{/* It keeps the focus while its copy is restored. */}
				<AlertDialogTrigger
					render={
						<Button
							variant="secondary"
							disabled={disabled}
							focusableWhenDisabled
						/>
					}
				>
					{t("careers.backups.restore")}
				</AlertDialogTrigger>
				<AlertDialogContent
					title={t("careers.backups.confirm.title", { date })}
					description={
						<span role="status">
							{current
								? t(outcomes[current], { date })
								: health.isFetching && t("draft.loading")}
						</span>
					}
					body={
						health.error &&
						!health.isFetching && (
							<div className="mt-2 text-bad">
								<CoreErrorMessage error={health.error} />
							</div>
						)
					}
				>
					<AlertDialogCancel>
						{t("careers.confirmDelete.cancel")}
					</AlertDialogCancel>
					<AlertDialogAction disabled={!current} onClick={restore}>
						{t("careers.backups.restore")}
					</AlertDialogAction>
				</AlertDialogContent>
			</AlertDialog>
		</li>
	);
}

/** The «Copias» button of a career's row and its dialog. */
export function BackupsDialog({
	career,
	name,
	status,
	shown,
	trigger,
	disabled,
	onRestored,
	onDamage,
}: {
	career: string;
	/** The career's name, for the title. */
	name: string;
	/** As the list shows it. */
	status: Exclude<CareerStatus, "unreadable">;
	/** What the loading screen shows of it, but its date: the copy's. */
	shown: CareerShown;
	/** «Copias», or «Restaurar copia» for a damaged career. */
	trigger: string;
	disabled: boolean;
	/** The copy is in place: the row opens the career. */
	onRestored: () => void;
	/** It closed having found damage the list does not know (#1948). */
	onDamage: () => void;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const backups = useCareerBackups(career, open);
	const health = useCareerHealth(career, open);
	const restore = useRestoreBackup(() => {
		setOpen(false);
		onRestored();
	});
	const { visible: covered } = useCareerEntry();
	const restoring = restore.isPending;
	const copies = backups.data;

	// Not while it is open: the career's row changes, and its dialog with it.
	// The answer may also come once closed.
	const foundDamage =
		!open && status !== "damaged" && health.data === "damaged";
	useEffect(() => {
		if (foundDamage) onDamage();
	}, [foundDamage, onDamage]);

	const body = (
		<div className="mt-4 flex flex-col gap-2">
			{backups.error && (
				<div className="text-bad">
					<CoreErrorMessage error={backups.error} />
				</div>
			)}
			{copies?.length === 0 && (
				<p className="text-muted">
					{t(
						status === "damaged"
							? "careers.backups.noneValid"
							: "careers.backups.empty",
					)}
				</p>
			)}
			{copies && copies.length > 0 && (
				<ul aria-label={t("careers.backups")} className="flex flex-col gap-2">
					{copies.map((backup) => (
						<BackupRow
							key={backup.copy}
							backup={backup}
							health={health}
							disabled={restoring}
							restore={() => {
								// The confirmation can be clicked again while it fades.
								if (restoring) return;
								restore.mutate({
									id: career,
									copy: backup.copy,
									shown: { ...shown, gameDate: backup.gameDate },
								});
							}}
						/>
					))}
				</ul>
			)}
			{restore.error && (
				<div className="text-bad">
					<CoreErrorMessage error={restore.error} />
				</div>
			)}
		</div>
	);

	return (
		<AlertDialog
			open={open && !(restoring && covered)}
			onOpenChange={(next) => {
				if (restoring) return;
				setOpen(next);
				if (!next) restore.reset();
			}}
		>
			<AlertDialogTrigger variant="secondary" disabled={disabled}>
				{trigger}
			</AlertDialogTrigger>
			<AlertDialogContent
				className="w-[min(620px,calc(100vw-32px))]"
				title={t("careers.backups.title", { name })}
				description={t("careers.backups.description")}
				body={body}
			>
				<p role="status" className="mr-auto self-center text-muted">
					{restoring && t("careers.backups.restoring")}
				</p>
				<AlertDialogCancel disabled={restoring}>
					{t("careers.backups.close")}
				</AlertDialogCancel>
			</AlertDialogContent>
		</AlertDialog>
	);
}
