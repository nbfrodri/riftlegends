import type { CareerHomeRanking } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { Movement } from "../world-ranking";
import { rowTone } from "./section";

export const TOP = 5;

/**
 * The world's top five and the place of the user's team (plan 51, U7); a
 * click anywhere opens the ranking. A label, so that the arrows keep their
 * tooltip out of the button.
 */
export function RankingCard({
	rows,
	mine,
	teamName,
	open,
}: {
	rows: CareerHomeRanking["rows"];
	mine: string;
	teamName: (team: string) => string;
	open: () => void;
}) {
	const { t } = useTranslation();
	const title = t("ranking.title");
	const shown = rows.filter((row, at) => at < TOP || row.team === mine);
	return (
		<section aria-label={title} className="grid min-h-0 min-w-0">
			<label className="press group flex min-h-0 cursor-pointer flex-col gap-2 outline-offset-2 has-focus-visible:outline-2 has-focus-visible:outline-action">
				<button
					type="button"
					onClick={open}
					// The label would name it with the whole table.
					aria-label={title}
					className="flex h-7 cursor-pointer items-center text-left font-semibold text-[clamp(15px,1.15vw,20px)] leading-none outline-none group-hover:text-action"
				>
					{title}
				</button>
				<span className="grid min-h-0 flex-1 auto-rows-fr gap-px">
					{shown.map((row) => (
						<span
							key={row.team}
							aria-current={row.team === mine || undefined}
							className={cn(
								"flex min-h-0 items-center gap-2 bg-panel px-3 group-hover:bg-surface",
								rowTone(row.team === mine),
							)}
						>
							<span className="w-6 shrink-0 text-muted">{row.place}</span>
							<TeamCrest
								id={row.team}
								name={teamName(row.team)}
								className="h-[clamp(18px,2.8vh,28px)] w-[clamp(24px,2vw,36px)] shrink-0"
							/>
							<span className="min-w-0 flex-1 truncate">
								{teamName(row.team)}
							</span>
							{/* Before the first week closes, every team would be new. */}
							{row.placeChange.direction !== "new" && <Movement row={row} />}
						</span>
					))}
				</span>
			</label>
		</section>
	);
}
