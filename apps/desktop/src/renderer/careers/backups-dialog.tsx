import type { CareerBackup } from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { useCareerBackups, useRestoreBackup } from "./careers";
import { Fact, formatGameDate, formatMoment } from "./fact";

// «Copias» (plan 28, B4 and B5): the copies of a career it may restore, each
// with its game date and when it was saved. «Restaurar» asks first; the career
// then goes back to the copy and the current one becomes the safety copy.

/** What each safety copy is; every other copy is a monthly one. */
const kinds: Record<
	string,
	"careers.backups.safety" | "careers.backups.migrate"
> = {
	safety: "careers.backups.safety",
	"safety-migrate": "careers.backups.migrate",
};

function BackupRow({
	backup,
	restore,
}: {
	backup: CareerBackup;
	restore: () => void;
}) {
	const { t, i18n } = useTranslation();
	const date = formatGameDate(i18n.language, backup.gameDate);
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
				<AlertDialogTrigger variant="secondary">
					{t("careers.backups.restore")}
				</AlertDialogTrigger>
				<AlertDialogContent
					title={t("careers.backups.confirm.title", { date })}
					description={t("careers.backups.confirm.description", { date })}
				>
					<AlertDialogCancel>
						{t("careers.confirmDelete.cancel")}
					</AlertDialogCancel>
					<AlertDialogAction onClick={restore}>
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
	trigger,
	disabled,
	onRestored,
}: {
	career: string;
	/** The career's name, for the title. */
	name: string;
	/** «Copias», or «Restaurar copia» for a damaged career. */
	trigger: string;
	disabled: boolean;
	/** The copy is in place: the row opens the career. */
	onRestored: () => void;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const backups = useCareerBackups(career, open);
	const restore = useRestoreBackup();
	const copies = backups.data;

	const body = (
		<div className="mt-4 flex flex-col gap-2">
			{backups.error && (
				<div className="text-bad">
					<CoreErrorMessage error={backups.error} />
				</div>
			)}
			{copies?.length === 0 && (
				<p className="text-muted">{t("careers.backups.empty")}</p>
			)}
			{copies && copies.length > 0 && (
				<ul aria-label={t("careers.backups")} className="flex flex-col gap-2">
					{copies.map((backup) => (
						<BackupRow
							key={backup.copy}
							backup={backup}
							restore={() =>
								restore.mutate(
									{ id: career, copy: backup.copy },
									{
										onSuccess: () => {
											setOpen(false);
											onRestored();
										},
									},
								)
							}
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
			open={open}
			onOpenChange={(next) => {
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
				<AlertDialogCancel disabled={restore.isPending}>
					{t("careers.backups.close")}
				</AlertDialogCancel>
			</AlertDialogContent>
		</AlertDialog>
	);
}
