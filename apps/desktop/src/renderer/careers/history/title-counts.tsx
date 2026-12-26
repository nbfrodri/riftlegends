import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { EventLogo } from "./event-logo";

/** How many times each competition was won. */
export function TitleCounts({
	counts,
	none,
	large = false,
	className,
}: {
	counts: readonly (readonly [tournament: string, count: number])[];
	/** Said when nothing was won. */
	none: string;
	large?: boolean;
	className?: string;
}) {
	const { t } = useTranslation();
	if (!counts.length)
		return <p className={cn("text-[14px] text-muted", className)}>{none}</p>;
	return (
		<ul
			aria-label={t("history.titles")}
			className={cn("flex items-center gap-3.5", className)}
		>
			{counts.map(([tournament, count]) => (
				<li key={tournament} className="flex items-center gap-1.5">
					<EventLogo
						competition={tournament}
						className={large ? "size-8" : "size-6"}
					/>
					<b
						className={cn(
							"font-bold font-display tracking-[-0.03em]",
							large ? "text-[24px] leading-none" : "text-[17px]",
						)}
					>
						{count}
					</b>
				</li>
			))}
		</ul>
	);
}
