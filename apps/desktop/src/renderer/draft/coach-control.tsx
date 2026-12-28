import { Button } from "@rift-legends/ui-kit/components/button";
import { Hand, Megaphone } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useDraftSession } from "./session";

/** The buttons of the board's turn bar, over the line with the selection. */
export const COMPACT = "border px-2 py-[3px] text-[13px]";

/** The button that hands the draft over or takes it back. */
export const COACH_CONTROL = "[data-coach-control]";

/**
 * For a button that others take the place of: the second click of a double
 * click and the repeats of a held Enter do nothing.
 */
export const pressOnce = (press: () => void) => ({
	onClick: (event: MouseEvent) => {
		if (event.detail <= 1) press();
	},
	onKeyDown: (event: KeyboardEvent) => {
		if (event.key === "Enter" && event.repeat) event.preventDefault();
	},
});

/** The name of the coach of the user's team, or `null` for a team without one. */
export function useMyCoach(): string | null {
	const { options, mine } = useDraftSession();
	return options.teams.find((team) => team.id === mine)?.coach?.name ?? null;
}

/**
 * Hands the draft over to the team's coach and takes it back (plan 59, #1276).
 * One button in one place, so it keeps the focus when it changes.
 */
export function CoachControl({
	compact = false,
	disabled = false,
	onHandOver,
	onTakeBack,
}: {
	/** One line, for the turn bar. */
	compact?: boolean;
	/** The user's own move is on its way: the turn is no longer to hand over. */
	disabled?: boolean;
	onHandOver?: () => void;
	onTakeBack?: () => void;
}) {
	const { t } = useTranslation();
	const { mine, coached, setCoached } = useDraftSession();
	const coach = useMyCoach();
	if (!mine) return null;
	const Icon = coached ? Hand : Megaphone;
	return (
		<div className="flex min-w-0 items-center gap-3">
			{coached && (
				<p
					className={`min-w-0 ${compact ? "flex items-baseline gap-1.5 text-[13px]" : "text-right leading-tight"}`}
				>
					<Trans
						t={t}
						i18nKey={coach ? "draft.coach.drafts" : "draft.coach.draftsUnnamed"}
						values={{ coach }}
						components={{
							label: (
								<span
									className={`text-muted ${compact ? "" : "block text-[12px]"}`}
								/>
							),
							name: <strong className="block max-w-[26ch] truncate" />,
						}}
					/>
				</p>
			)}
			<Button
				data-coach-control
				variant="secondary"
				className={compact ? COMPACT : undefined}
				disabled={disabled && !coached}
				{...pressOnce(() => {
					(coached ? onTakeBack : onHandOver)?.();
					setCoached(!coached);
				})}
			>
				<Icon aria-hidden="true" className={compact ? "size-3.5" : "size-4"} />
				{t(coached ? "draft.coach.takeBack" : "draft.coach.handOver")}
			</Button>
		</div>
	);
}
