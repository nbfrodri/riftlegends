import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { CardRadio } from "./card-radio";
import { ClubCrest } from "./club-crest";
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
	/** Four in a row: no room for whole names on one line. */
	const many = editions.length > 3;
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
							"flex min-w-0 flex-1 items-center border py-1.5",
							many ? "gap-2 px-2" : "gap-2.5 px-3",
							at === open
								? "border-action bg-canvas"
								: "border-transparent bg-surface hover:border-muted hover:bg-line",
						)}
					>
						<ClubCrest club={champion} className="h-7 w-8 shrink-0" />
						<span aria-hidden="true" className="min-w-0">
							<b
								className={cn(
									"block leading-tight",
									many ? "line-clamp-2 text-[13px]" : "truncate text-[14px]",
									at === open && "text-action",
								)}
							>
								{champion.name}
							</b>
							<span className="block text-[13px] text-muted leading-tight">
								{many ? split?.short : split?.name}
							</span>
						</span>
					</CardRadio>
				</Tooltip>
			))}
		</div>
	);
}
