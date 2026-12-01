import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { HardDrive, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssets } from ".";

/** Settings, Data: what the cache takes and «Clear cache» (plan 32, C2 and C3). */
export function CacheSettings() {
	const { t, i18n } = useTranslation();
	const { status, size: measure, clear } = useAssets();
	const titleId = useId();
	const state = status?.state;
	// Undefined while measuring; null when the folder cannot be read.
	const [size, setSize] = useState<number | null>();

	// Measured again whenever the cache changes state (a download ends).
	useEffect(() => {
		if (state === undefined) return;
		let current = true;
		measure().then(
			(bytes) => current && setSize(bytes),
			() => current && setSize(null),
		);
		return () => {
			current = false;
		};
	}, [measure, state]);

	const busy = state === undefined || state === "syncing";
	const megabytes = (bytes: number) =>
		new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(
			bytes / 1_000_000,
		);

	return (
		<section aria-labelledby={titleId} className="max-w-[640px]">
			<h2
				id={titleId}
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.cache.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.cache.description")}</p>
			<div className="mt-3 flex items-center gap-3">
				<HardDrive
					size={20}
					aria-hidden="true"
					className="shrink-0 text-muted"
				/>
				<p aria-live="polite" className="min-w-0 flex-1 tabular-nums">
					{size === undefined
						? t("settings.cache.measuring")
						: size === null
							? t("settings.cache.unknown")
							: t("settings.cache.size", { size: megabytes(size) })}
				</p>
				<AlertDialog>
					<AlertDialogTrigger variant="ghost" disabled={busy}>
						<Trash2 size={16} aria-hidden="true" />
						{t("settings.cache.clear")}
					</AlertDialogTrigger>
					<AlertDialogContent
						title={t("settings.cache.confirm.title")}
						description={t("settings.cache.confirm.description")}
					>
						<AlertDialogCancel>
							{t("settings.cache.confirm.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction onClick={clear}>
							{t("settings.cache.confirm.action")}
						</AlertDialogAction>
					</AlertDialogContent>
				</AlertDialog>
			</div>
		</section>
	);
}
