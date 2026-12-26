import { MAX_ROUNDS } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";

// The answers of the user, below what they answer (#1620): each button with
// what it does under it, or why it cannot be pressed.

/** In three columns whatever there is, the main one always last. */
export const Acts = ({
	label,
	children,
}: {
	/** Of what can be done, when nothing around it says so. */
	label?: string;
	children: ReactNode;
}) => (
	<div
		{...(label && { role: "group", "aria-label": label })}
		className="grid min-h-[84px] auto-cols-[calc((100%-24px)/3)] grid-flow-col items-start justify-end gap-3 border-line border-t pt-3.5"
	>
		{children}
	</div>
);

export function Act({
	children,
	note,
	main = false,
	off = false,
	warn = false,
	focused = false,
	onClick,
}: {
	children: ReactNode;
	note?: ReactNode;
	main?: boolean;
	/** It cannot be pressed, and `note` says why; it still takes the focus. */
	off?: boolean;
	/** What it does has a cost. */
	warn?: boolean;
	/** Takes the focus when it appears. */
	focused?: boolean;
	/** Without it, it sends the form it is in. */
	onClick?: () => void;
}) {
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (focused) button.current?.focus({ preventScroll: true });
	}, [focused]);
	return (
		<span className="grid content-start gap-1.5">
			<Button
				ref={button}
				type={onClick ? "button" : "submit"}
				variant={main ? "default" : "secondary"}
				disabled={off}
				focusableWhenDisabled
				aria-describedby={note ? id : undefined}
				{...(onClick && { onClick })}
				className="w-full whitespace-nowrap text-[15px]"
			>
				{children}
			</Button>
			{note && (
				<span
					id={id}
					className={cn(
						"text-center text-[13px] leading-tight",
						warn ? "text-warn" : "text-muted",
					)}
				>
					{note}
				</span>
			)}
		</span>
	);
}

const ROUNDS = Array.from({ length: MAX_ROUNDS }, (_, index) => index + 1);

/** A pip for each round: those used off, the one in play lit. */
export function Rounds({ now }: { now: number }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-muted leading-none">
			<span aria-hidden="true" className="flex gap-1">
				{ROUNDS.map((round) => (
					<i
						key={round}
						className={cn(
							"h-2.5 w-5",
							round < now
								? "bg-line"
								: round === now
									? "bg-action"
									: "border border-muted",
						)}
					/>
				))}
			</span>
			{now === MAX_ROUNDS
				? t("contract.answer.lastRound")
				: t("contract.answer.round", { round: now, rounds: MAX_ROUNDS })}
		</span>
	);
}
