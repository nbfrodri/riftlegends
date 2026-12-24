import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";

export function StatsError({
	error,
	refetch,
	inline = false,
}: {
	error: Error;
	refetch: () => Promise<unknown>;
	/** On one line, for a row of a card. */
	inline?: boolean | undefined;
}) {
	const { t } = useTranslation();
	return (
		<div
			className={cn(
				"flex",
				inline
					? "h-7 items-center gap-2 overflow-hidden text-[12px] leading-tight"
					: "flex-col items-start gap-3",
			)}
		>
			<CoreErrorMessage error={error} />
			<Button
				variant="secondary"
				onClick={() => void refetch()}
				className={cn(inline && "h-7 shrink-0 px-2 text-[12px]")}
			>
				{t("settings.content.retry")}
			</Button>
		</div>
	);
}
