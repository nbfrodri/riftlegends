import {
	Select,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { useTranslation } from "react-i18next";
import { PlainOptions } from "../../plain-options";
import { StatSeasonSelect } from "../stat-season-select";
import { useStatText } from "../stat-text";
import type { CardStats, StatChoice } from "./use-card-stats";

/** The season and, for someone with several lines in it, which one. */
export function StatPickers({
	stats: { seasons, previousYear, season, lines, line },
	onChoose,
}: {
	stats: CardStats;
	onChoose: (choice: StatChoice) => void;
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
		// One over the other in the column; Versus keeps them on one line.
		<div className="flex flex-wrap gap-2 text-[14px]">
			<StatSeasonSelect
				seasons={seasons}
				previousYear={previousYear}
				season={season}
				onChange={(next) => onChoose({ season: next })}
				className="min-w-0 flex-[1_1_130px]"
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
						className="min-w-0 flex-[1_1_130px]"
					>
						<SelectValue />
					</SelectTrigger>
					<PlainOptions items={items} />
				</Select>
			)}
		</div>
	);
}
