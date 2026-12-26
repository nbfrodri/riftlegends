import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { CardRadio } from "./card-radio";
import type { Edition } from "./history-view";

/** Each split and its winner; the open one is framed, as it has a crest. */
export function SplitCards({
	league,
	editions,
	open,
	onOpen,
	untitled,
}: {
	league: string;
	editions: readonly Edition[];
	open: number;
	onOpen: (edition: number) => void;
	/** The split that has no champion, if any. */
	untitled: string | undefined;
}) {
	const { t } = useTranslation();
	const group = useId();
	return (
		<div
			role="radiogroup"
			aria-label={t("history.splits", { league })}
			className="flex gap-2"
		>
			{editions.map(({ split, champion }, at) => (
				<Tooltip
					key={split?.name}
					heading={champion.name}
					content={
						untitled ? t("history.untitled", { split: untitled }) : split?.name
					}
				>
					<CardRadio
						group={group}
						label={`${split?.name}, ${champion.name}`}
						checked={at === open}
						onPick={() => onOpen(at)}
						className={cn(
							"flex min-w-0 flex-1 items-center gap-2.5 border px-3 py-1.5",
							at === open
								? "border-action bg-canvas"
								: "border-transparent bg-surface hover:border-muted hover:bg-line",
						)}
					>
						<TeamCrest
							id={champion.id}
							name={champion.name}
							className="h-7 w-8 shrink-0"
						/>
						<span aria-hidden="true" className="min-w-0">
							<b
								className={cn(
									"block truncate text-[14px] leading-tight",
									at === open && "text-action",
								)}
							>
								{champion.name}
							</b>
							<span className="block text-[13px] text-muted leading-tight">
								{split?.name}
							</span>
						</span>
					</CardRadio>
				</Tooltip>
			))}
		</div>
	);
}
