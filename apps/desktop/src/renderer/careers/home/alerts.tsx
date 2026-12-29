import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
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
	/**
	 * Opens what it tells about: the whole alert is then the button, which gets
	 * the focus back.
	 */
	readonly open?: (trigger: HTMLElement) => void;
}

/**
 * Two rows of two: more would leave the match without room. What does not fit
 * has its own screen, and the sidebar says how many messages wait (#2123).
 */
const SHOWN = 4;

const cell =
	"flex min-w-0 items-center gap-3 bg-panel px-3 py-[clamp(6px,1vh,12px)] text-left";

export function AlertList({ alerts }: { alerts: readonly HomeAlert[] }) {
	const { t } = useTranslation();
	if (!alerts.length) return null;
	return (
		<div role="status" aria-atomic="false" className="shrink-0">
			<ul
				aria-label={t("career.alerts.title")}
				className={cn("grid gap-[2px]", alerts.length > 1 && "grid-cols-2")}
			>
				{alerts.slice(0, SHOWN).map((alert) => (
					<Alert key={alert.key} alert={alert} />
				))}
			</ul>
		</div>
	);
}

function Alert({ alert }: { alert: HomeAlert }) {
	const { picture, text, detail, until, open } = alert;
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
				<div className={cell}>{content}</div>
			)}
		</li>
	);
}
