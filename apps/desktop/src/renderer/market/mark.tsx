import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, Clock, X } from "lucide-react";
import type { CellState } from "./talk-cells";

const MARKS = {
	yes: { Icon: Check, tone: "bg-good" },
	no: { Icon: X, tone: "bg-bad" },
	wait: { Icon: Clock, tone: "bg-series-3" },
};

/** Said in words next to it. */
export function Mark({ state, size }: { state: CellState; size: number }) {
	if (state !== "yes" && state !== "no" && state !== "wait") return null;
	const { Icon, tone } = MARKS[state];
	return (
		<span
			aria-hidden="true"
			className={cn(
				"grid shrink-0 place-items-center rounded-full text-on-action",
				tone,
			)}
			style={{ width: size, height: size }}
		>
			<Icon strokeWidth={3} size={Math.round(size * 0.62)} />
		</span>
	);
}
