import type { CoreError, SaveFailure } from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogContent,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { useTranslation } from "react-i18next";

const reasons = {
	"disk-full": "saveFailed.reason.disk-full",
	"read-only": "saveFailed.reason.read-only",
	"disk-error": "saveFailed.reason.disk-error",
} as const satisfies Record<SaveFailure, string>;

/** A reason of the disk; one this build does not know is a disk error. */
export const diskReason = (reason: unknown) =>
	typeof reason === "string" && Object.hasOwn(reasons, reason)
		? (reason as SaveFailure)
		: "disk-error";

/** The words for why a career could not be written. */
export const reasonKey = (reason: unknown) => reasons[diskReason(reason)];

/**
 * «Could not save» (plan 28, G2): the core could not write a command, so the
 * career stays as it was last saved. It says why in words; the next command
 * tries again.
 */
export function SaveFailedDialog({
	error,
	open,
	onClose,
}: {
	/** The last `save-failed` rejection; it stays while the dialog fades out. */
	error: CoreError | undefined;
	open: boolean;
	onClose(): void;
}) {
	const { t } = useTranslation();
	return (
		<AlertDialog
			open={open}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<AlertDialogContent
				title={t("saveFailed.title")}
				description={`${t(reasonKey(error?.params.reason))} ${t("saveFailed.kept")}`}
			>
				<AlertDialogAction>{t("saveFailed.close")}</AlertDialogAction>
			</AlertDialogContent>
		</AlertDialog>
	);
}
