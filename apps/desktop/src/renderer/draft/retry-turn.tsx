import { Button } from "@rift-legends/ui-kit/components/button";
import { useTranslation } from "react-i18next";
import { COACH_CONTROL, pressOnce } from "./coach-control";
import { useDraftSession } from "./session";

/**
 * Why the core refused the turn of the rival or the coach. The dialog of a
 * failed save already says it aloud; any other error is an alert here.
 */
export function RejectedText({ className = "" }: { className?: string }) {
	const { t } = useTranslation();
	const { rejection } = useDraftSession();
	if (!rejection) return null;
	return rejection.code === "save-failed" ? (
		<p data-rejection className={className}>
			{t("saveFailed.title")}
		</p>
	) : (
		<p
			data-rejection
			role="alert"
			className="line-clamp-2 text-[14px] leading-tight"
		>
			{t(`errors.${rejection.code}`, rejection.params)}
		</p>
	);
}

/** Tries the refused turn again; the focus passes to who drafts, beside it. */
export function RetryButton({ className }: { className?: string }) {
	const { t } = useTranslation();
	const { retry } = useDraftSession();
	return (
		<Button
			className={className}
			{...pressOnce(() => {
				document.querySelector<HTMLElement>(COACH_CONTROL)?.focus();
				retry();
			})}
		>
			{t("careers.retry")}
		</Button>
	);
}

/** Both, where the footer of a screen without a turn bar has its main button. */
export function RetryTurn() {
	const { rejection } = useDraftSession();
	return (
		rejection && (
			<>
				<RejectedText className="font-bold" />
				<RetryButton />
			</>
		)
	);
}
