import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { CardRadio } from "./card-radio";
import { EventLogo } from "./event-logo";
import { type PastClub, yearsAround } from "./history-view";

/** Ten years with who won Worlds; choosing the outer ones moves on. */
export function YearStrip({
	first,
	last,
	year,
	careerFrom,
	champions,
	onPick,
}: {
	first: number;
	last: number;
	year: number;
	/** The first year of the career: the others are real. */
	careerFrom: number;
	/** Who won Worlds, by year. */
	champions: ReadonlyMap<number, PastClub>;
	onPick: (year: number) => void;
}) {
	const { t } = useTranslation();
	const group = useId();
	return (
		<div
			role="radiogroup"
			aria-label={t("history.year")}
			className="flex h-[52px] min-w-0 gap-1"
		>
			{yearsAround({ first, last, year }).map((shown) => {
				const champion = champions.get(shown);
				return (
					<CardRadio
						key={shown}
						group={group}
						label={
							champion
								? `${shown}, ${champion.name} ${t("history.wins.worlds")}`
								: String(shown)
						}
						checked={shown === year}
						onPick={() => onPick(shown)}
						className={cn(
							"flex w-[52px] flex-col items-center justify-between border pt-1.5 pb-1 hover:bg-surface",
							shown === year
								? "border-action bg-canvas text-action"
								: "border-transparent text-muted",
							shown !== year && shown >= careerFrom && "bg-panel",
						)}
					>
						<span aria-hidden="true">
							{champion ? (
								<TeamCrest
									id={champion.id}
									name={champion.name}
									className="h-6 w-8"
								/>
							) : (
								<EventLogo competition="worlds" className="size-6 opacity-40" />
							)}
						</span>
						<b aria-hidden="true" className="text-[13px] leading-none">
							{shown}
						</b>
					</CardRadio>
				);
			})}
		</div>
	);
}
