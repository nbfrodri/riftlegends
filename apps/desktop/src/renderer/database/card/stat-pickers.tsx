import {
	Select,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { PlainOptions } from "../../plain-options";
import { StatSeasonSelect } from "../stat-season-select";
import { useStatText } from "../stat-text";
import type { CardStats, StatChoice } from "./use-card-stats";

/** The season and, for someone with several lines in it, which one. */
export function StatPickers({
	stats: { seasons, previousYear, season, lines, line },
	onChoose,
	className,
}: {
	stats: CardStats;
	onChoose: (choice: StatChoice) => void;
	className?: string;
}) {
	const { t } = useTranslation();
	const text = useStatText(season);
	const items = lines.map((option, index) => ({
		value: String(index),
		label: t("stats.line.option", {
			league: text.league(option.league),
			role: t(`market.role.${option.role}`),
		}),
	}));
	return (
		<div className={cn("flex gap-2 text-[14px]", className)}>
			<StatSeasonSelect
				seasons={seasons}
				previousYear={previousYear}
				season={season}
				onChange={(next) => onChoose({ season: next })}
				className="min-w-0 flex-1"
			/>
			{line && lines.length > 1 && (
				<Select
					items={items}
					value={String(lines.indexOf(line))}
					onValueChange={(value) =>
						value && onChoose({ season, line: lines[Number(value)] })
					}
				>
					<SelectTrigger
						aria-label={t("stats.line")}
						className="min-w-0 flex-1"
					>
						<SelectValue />
					</SelectTrigger>
					<PlainOptions items={items} />
				</Select>
			)}
		</div>
	);
}
