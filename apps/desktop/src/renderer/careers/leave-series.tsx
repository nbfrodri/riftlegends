import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { useTranslation } from "react-i18next";
import type { SeriesStep } from "./career-series";

/** «Menú principal» in the middle of a series (#2239): saved, and where it goes on. */
export function LeaveSeries({
	step,
	onClose,
	onLeave,
}: {
	step: SeriesStep;
	onClose: () => void;
	onLeave: () => void;
}) {
	const { t } = useTranslation();
	return (
		<AlertDialog open onOpenChange={(open) => !open && onClose()}>
			<AlertDialogContent
				title={t("career.leave.title")}
				description={t(`career.leave.${step.stage}`, { game: step.game })}
			>
				<AlertDialogCancel>{t("career.leave.cancel")}</AlertDialogCancel>
				<AlertDialogAction onClick={onLeave}>
					{t("career.leave.confirm")}
				</AlertDialogAction>
			</AlertDialogContent>
		</AlertDialog>
	);
}
