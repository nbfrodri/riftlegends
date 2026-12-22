import { cn } from "@rift-legends/ui-kit/lib/utils";

// A value of the core's 0 to 10,000 scale as a bar: the board's trust and the
// manager's reputation (plan 14 §6, T4 and Y4).

const FULL = 10_000;

export function Meter({
	label,
	value,
	text,
	fill = "bg-action",
}: {
	label: string;
	value: number;
	/** The value in words, which the screen reader says. */
	text: string;
	fill?: string;
}) {
	return (
		<div className="h-2 min-w-0 flex-1 bg-surface">
			<meter
				className="sr-only"
				aria-label={label}
				aria-valuetext={text}
				min={0}
				max={FULL}
				value={value}
			/>
			<div
				aria-hidden="true"
				className={cn("h-full", fill)}
				style={{ width: `${(value / FULL) * 100}%` }}
			/>
		</div>
	);
}
