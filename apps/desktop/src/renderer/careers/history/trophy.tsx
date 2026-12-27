import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { EventLogo } from "./event-logo";

/** A title, or a lost final in grey and dashed. */
export const Trophy = ({
	tournament,
	won,
	size,
	children,
}: {
	tournament: string;
	won: boolean;
	/** In pixels. */
	size: number;
	children?: ReactNode;
}) => (
	<span
		className={cn(
			"relative grid shrink-0 place-items-center",
			won ? "bg-line" : "border border-line border-dashed opacity-60 grayscale",
		)}
		style={{ width: size, height: size }}
	>
		<EventLogo competition={tournament} className="size-[80%]" />
		{children}
	</span>
);
