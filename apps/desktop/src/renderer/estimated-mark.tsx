import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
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

/** A text that is estimated: marked, explained on hover and read out. */
export function EstimatedText({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	return (
		<Tooltip content={t("staff.estimatedWhy")}>
			<span className="relative mr-2 inline-block">
				{children}
				<EstimatedMark />
				<span className="sr-only"> ({t("staff.estimatedText")})</span>
			</span>
		</Tooltip>
	);
}
