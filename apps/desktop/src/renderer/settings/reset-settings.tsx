import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { RotateCcw } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { SERIES_MARK_KEY } from "../careers/series-mark";
import { resetMainSettings } from "../display/display-store";

const PREFIX = "riftlegends.";

function clearStoredSettings(): void {
	try {
		const keys = Object.keys(localStorage).filter(
			(key) => key.startsWith(PREFIX) && key !== SERIES_MARK_KEY,
		);
		for (const key of keys) localStorage.removeItem(key);
	} catch {
		// Storage may be unavailable: nothing was stored, then.
	}
}

/**
 * Settings, Data: «Reset settings» (plan 32, C4). Clears every
 * `riftlegends.*` key but the step of a series left halfway, and asks main for its defaults; main then reloads the
 * page, so the language follows the system again. The cache stays.
 */
export function ResetSettings() {
	const { t } = useTranslation();
	const titleId = useId();

	async function reset() {
		clearStoredSettings();
		try {
			await resetMainSettings();
		} catch (error) {
			console.error("Could not reset main's settings", error);
		}
	}

	return (
		<section aria-labelledby={titleId} className="max-w-[640px]">
			<h2
				id={titleId}
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.reset.title")}
			</h2>
			<div className="mt-3">
				<AlertDialog>
					<AlertDialogTrigger variant="ghost">
						<RotateCcw size={16} aria-hidden="true" />
						{t("settings.reset.action")}
					</AlertDialogTrigger>
					<AlertDialogContent
						title={t("settings.reset.confirm.title")}
						description={t("settings.reset.confirm.description")}
					>
						<AlertDialogCancel>
							{t("settings.reset.confirm.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction onClick={reset}>
							{t("settings.reset.confirm.action")}
						</AlertDialogAction>
					</AlertDialogContent>
				</AlertDialog>
			</div>
		</section>
	);
}
