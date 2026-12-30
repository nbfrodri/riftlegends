import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { useTranslation } from "react-i18next";
import type { SeriesStep } from "./season-series";

/** «Menú principal» in the middle of a series (#2239): where it goes on, and what becomes of it. */
export function LeaveSeries({
	text,
	step,
	onClose,
	onLeave,
}: {
	/** What its mode adds to the place. */
	text: "career.leave.saved" | "tournament.leave.unsaved";
	step: SeriesStep;
	onClose: () => void;
	onLeave: () => void;
}) {
	const { t } = useTranslation();
	return (
		<AlertDialog open onOpenChange={(open) => !open && onClose()}>
			<AlertDialogContent
				title={t("draft.leave.title")}
				description={t(text, {
					place: t(`draft.leave.${step.stage}`, { game: step.game }),
				})}
			>
				<AlertDialogCancel>{t("draft.leave.cancel")}</AlertDialogCancel>
				<AlertDialogAction onClick={onLeave}>
					{t("draft.leave.confirm")}
				</AlertDialogAction>
			</AlertDialogContent>
		</AlertDialog>
	);
}
