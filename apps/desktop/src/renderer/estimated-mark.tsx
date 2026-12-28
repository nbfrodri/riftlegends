import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** The mark of a value that was estimated rather than read (#858). */
export const EstimatedMark = () => (
	<span
		aria-hidden="true"
		data-slot="estimated-mark"
		className="absolute top-0 left-full pl-px font-normal text-[0.75em] text-muted leading-none"
	>
		*
	</span>
);

/**
 * A text that is estimated: marked, explained on hover and read out. In a
 * column of figures the mark hangs outside it, so the digits stay in line.
 */
export function EstimatedText({
	children,
	hanging = false,
	why,
	focusable = why !== undefined,
}: {
	children: ReactNode;
	hanging?: boolean;
	/** Another reason than the source, which the keyboard can also reach. */
	why?: string;
	/** Not in a table, where a header says why instead of every cell. */
	focusable?: boolean;
}) {
	const { t } = useTranslation();
	return (
		<Tooltip content={why ?? t("staff.estimatedWhy")} focusable={focusable}>
			<span className={cn("relative inline-block", !hanging && "mr-2")}>
				{children}
				<EstimatedMark />
				<span className="sr-only"> ({t("staff.estimatedText")})</span>
			</span>
		</Tooltip>
	);
}
