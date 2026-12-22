import type { CoreError, SaveFailure } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useModalDialog } from "../modal-dialog";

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
 * tries again. A native modal, so it opens over the native modal the command
 * may come from: a portalled alert would stay under it, out of reach.
 */
export function SaveFailedDialog({
	error,
	onClose,
}: {
	/** The last `save-failed` rejection. */
	error: CoreError;
	onClose(): void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const title = useId();
	const description = useId();

	useModalDialog(dialog, { first: button });

	return (
		<dialog
			ref={dialog}
			role="alertdialog"
			aria-labelledby={title}
			aria-describedby={description}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			className="m-auto w-[min(460px,calc(100vw-32px))] max-w-none border border-line bg-panel p-6 text-text transition-opacity duration-150 ease-out backdrop:bg-canvas/80 motion-reduce:transition-none starting:opacity-0"
		>
			<h2
				id={title}
				className="font-bold font-display text-[clamp(18px,1.6vw,24px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("saveFailed.title")}
			</h2>
			<p id={description} className="mt-2 text-muted">
				{`${t(reasonKey(error.params.reason))} ${t("saveFailed.kept")}`}
			</p>
			<div className="mt-6 flex justify-end">
				<Button ref={button} onClick={onClose}>
					{t("saveFailed.close")}
				</Button>
			</div>
		</dialog>
	);
}
