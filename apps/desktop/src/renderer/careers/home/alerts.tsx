import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useModalDialog } from "../../modal-dialog";
import { opens, small } from "./section";

// What the career's home tells the user, in one list and one shape (#1996).
// A new source (`alert-sources.tsx`) only adds its alerts to it.

export interface HomeAlert {
	readonly key: string;
	/** A face, a crest or an icon; decorative, the text names it. */
	readonly picture: ReactNode;
	readonly text: string;
	readonly detail?: string | undefined;
	/** Until when it waits for an answer. */
	readonly until?: string | undefined;
	/** That day of the season, for the order; without one, it goes last. */
	readonly day?: number | null;
	/** What answers it; without `run`, not now. */
	readonly action?: {
		readonly label: string;
		readonly run: (() => void) | undefined;
	};
	/**
	 * Opens what it tells about: the whole alert is then the button, which gets
	 * the focus back.
	 */
	readonly open?: (trigger: HTMLElement | null) => void;
}

/** Two rows of two: more would leave the match without room. */
const SHOWN = 4;

const cell =
	"flex min-w-0 items-center gap-3 bg-panel px-3 py-[clamp(6px,1vh,12px)] text-left";

export function AlertList({
	alerts,
	fallback,
}: {
	alerts: readonly HomeAlert[];
	/** Takes the focus when the button that opened them all is gone. */
	fallback: RefObject<HTMLElement | null>;
}) {
	const { t } = useTranslation();
	const [all, setAll] = useState(false);
	const more = useRef<HTMLButtonElement>(null);
	const fit = alerts.length <= SHOWN;
	const shown = fit ? alerts : alerts.slice(0, SHOWN - 1);
	return (
		<>
			{alerts.length > 0 && (
				<div role="status" aria-atomic="false" className="shrink-0">
					<ul
						aria-label={t("career.alerts.title")}
						className={cn("grid gap-[2px]", alerts.length > 1 && "grid-cols-2")}
					>
						{shown.map((alert) => (
							<Alert key={alert.key} alert={alert} />
						))}
						{!fit && (
							<li className="grid min-w-0">
								<button
									ref={more}
									type="button"
									onClick={() => setAll(true)}
									className={cn(
										cell,
										opens,
										"cursor-pointer justify-center font-semibold",
									)}
								>
									{t("career.alerts.more", {
										count: alerts.length - shown.length,
									})}
								</button>
							</li>
						)}
					</ul>
				</div>
			)}
			{all && (
				<AllAlerts
					alerts={alerts}
					opener={more}
					fallback={fallback}
					onClose={() => setAll(false)}
				/>
			)}
		</>
	);
}

function Alert({ alert }: { alert: HomeAlert }) {
	const { picture, text, detail, until, action, open } = alert;
	const content = (
		<>
			<span
				aria-hidden="true"
				className="flex w-[clamp(30px,4.3vh,43px)] shrink-0 justify-center"
			>
				{picture}
			</span>
			<span className="min-w-0 flex-1 leading-tight">
				<span className="font-semibold text-[clamp(14px,1.05vw,18px)]">
					{text}
				</span>
				{detail && (
					<>
						{" "}
						<span className={cn("block text-muted", small)}>{detail}</span>
					</>
				)}
				{until && (
					<>
						{" "}
						<span className={cn("block text-warn", small)}>{until}</span>
					</>
				)}
			</span>
		</>
	);
	return (
		<li className="grid min-w-0">
			{open ? (
				<button
					type="button"
					onClick={(event) => open(event.currentTarget)}
					className={cn(cell, opens, "cursor-pointer")}
				>
					{content}
				</button>
			) : (
				<div className={cell}>
					{content}
					{action && (
						<Button
							variant="secondary"
							disabled={!action.run}
							onClick={action.run}
							className="px-3 py-1.5 text-[14px]"
						>
							{action.label}
						</Button>
					)}
				</div>
			)}
		</li>
	);
}

/** Every alert, those that did not fit too; answering one closes it. */
function AllAlerts({
	alerts,
	opener,
	fallback,
	onClose,
}: {
	alerts: readonly HomeAlert[];
	/** The button of the list that opened it. */
	opener: RefObject<HTMLElement | null>;
	fallback: RefObject<HTMLElement | null>;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const title = useId();
	useModalDialog(dialog, { fallback });
	const closing = (run: (() => void) | undefined) =>
		run &&
		(() => {
			onClose();
			run();
		});
	return (
		<dialog
			ref={dialog}
			aria-labelledby={title}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			className="m-auto max-h-[86vh] w-[min(92vw,640px)] flex-col overflow-hidden border border-line bg-canvas p-0 text-text backdrop:bg-black/65 open:flex"
		>
			<h2
				id={title}
				className="px-5 pt-4 pb-3 font-bold font-display text-[clamp(20px,3.2vh,30px)] leading-tight tracking-[-0.03em]"
			>
				{t("career.alerts.title")}
			</h2>
			<ul className="grid min-h-0 content-start gap-[2px] overflow-y-auto">
				{alerts.map(({ action, open, ...alert }) => {
					// This list is gone by then: the focus goes back to its button.
					const opened = open && closing(() => open(opener.current));
					return (
						<Alert
							key={alert.key}
							alert={{
								...alert,
								...(action && {
									action: { ...action, run: closing(action.run) },
								}),
								...(opened && { open: opened }),
							}}
						/>
					);
				})}
			</ul>
			<footer className="flex justify-end px-5 py-3">
				<Button variant="secondary" onClick={onClose}>
					{t("career.alerts.close")}
				</Button>
			</footer>
		</dialog>
	);
}
