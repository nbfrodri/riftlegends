import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CircleCheck, CircleHelp, CircleX, Clock } from "lucide-react";
import type { CellState } from "./talk-cells";

const MARKS = {
	yes: { Icon: CircleCheck, tone: "text-good" },
	maybe: { Icon: CircleHelp, tone: "text-warn" },
	no: { Icon: CircleX, tone: "text-bad" },
	wait: { Icon: Clock, tone: "text-series-3" },
};

/** The one mark of an answer in the Market. Said in words next to it. */
export function Mark({
	state,
	size,
}: {
	state: CellState | "maybe";
	size: number;
}) {
	if (!Object.hasOwn(MARKS, state)) return null;
	const { Icon, tone } = MARKS[state as keyof typeof MARKS];
	return (
		<Icon
			aria-hidden="true"
			strokeWidth={2}
			size={size}
			className={cn("shrink-0", tone)}
		/>
	);
}
