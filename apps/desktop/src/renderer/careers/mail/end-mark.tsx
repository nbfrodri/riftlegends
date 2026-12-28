import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CalendarX, Check, Minus, X } from "lucide-react";
import type { Ending } from "./letter";

const MARKS = {
	good: { Icon: Check, ring: "bg-good" },
	bad: { Icon: X, ring: "bg-bad" },
	other: { Icon: Minus, ring: "bg-muted" },
} as const;

/** How it ended, by its shape and not only its colour. */
export function EndMark({ end, size }: { end: Ending; size: number }) {
	if (end === "late")
		return (
			<CalendarX
				aria-hidden="true"
				size={size}
				className="shrink-0 text-muted"
			/>
		);
	const { Icon, ring } = MARKS[end];
	return (
		<span
			aria-hidden="true"
			className={cn(
				"grid shrink-0 place-items-center rounded-full text-on-action",
				ring,
			)}
			style={{ width: size, height: size }}
		>
			<Icon size={size * 0.62} strokeWidth={3} />
		</span>
	);
}
