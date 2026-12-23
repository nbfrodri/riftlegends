import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";

// The lines of a breakdown of money: in the board's meeting and in Finances.

export interface MoneyLine {
	readonly key: string;
	readonly label: string;
	/** Already in the chosen currency, without a sign: the label tells a cut. */
	readonly amount: ReactNode;
	readonly tone?: "good" | "bad" | undefined;
	/** A part of the line above. */
	readonly part?: boolean;
}

export function MoneyLines({
	lines,
	className,
}: {
	lines: readonly MoneyLine[];
	className?: string | undefined;
}) {
	return (
		<dl
			className={cn("grid gap-x-6 gap-y-1 text-[13px] leading-snug", className)}
		>
			{lines.map(({ key, label, amount, tone, part }) => (
				<div
					key={key}
					className={cn("flex justify-between gap-3", part && "ps-4")}
				>
					<dt className="text-muted">{label}</dt>
					<dd
						className={cn(
							"shrink-0 tabular-nums",
							tone === "good" && "text-good",
							tone === "bad" && "text-bad",
						)}
					>
						{amount}
					</dd>
				</div>
			))}
		</dl>
	);
}
