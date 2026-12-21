import { ArrowDown, ArrowUp } from "lucide-react";
import { Tooltip } from "./tooltip";

/** Positive means improvement, including a move to a lower rank number. */
export function ChangeArrow({
	delta,
	label,
}: {
	delta: number;
	label: string;
}) {
	if (!delta) return null;
	const Icon = delta > 0 ? ArrowUp : ArrowDown;
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				className={`inline-flex items-center font-semibold tabular-nums align-middle ${delta > 0 ? "text-good" : "text-bad"}`}
			>
				<Icon aria-hidden size={15} strokeWidth={2.5} />
				{Math.abs(delta)}
			</span>
		</Tooltip>
	);
}
