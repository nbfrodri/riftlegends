import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { type StatSeason, useStatText } from "./stat-text";

// The season of the pro stats (plan 42, U1): last season's real one, and
// each season of the career inside one. Last season credits Leaguepedia.

const keyOf = (season: StatSeason) => String(season);
const seasonOf = (key: string): StatSeason =>
	key === "previous" ? "previous" : Number(key);

export function StatSeasonSelect({
	seasons,
	previousYear,
	season,
	onChange,
	className,
}: {
	seasons: readonly StatSeason[];
	/** `null` for a career created before last season's stats. */
	previousYear: number | null;
	season: StatSeason;
	onChange: (season: StatSeason) => void;
	className?: string;
}) {
	const { t } = useTranslation();
	const text = useStatText(season);
	const items = seasons.map((option) => ({
		value: keyOf(option),
		label: text.season(option, previousYear),
	}));
	const trigger = (
		<SelectTrigger aria-label={t("stats.season")} className={className}>
			<SelectValue />
		</SelectTrigger>
	);
	return (
		<Select
			items={items}
			value={keyOf(season)}
			onValueChange={(value) => value && onChange(seasonOf(value))}
		>
			{season === "previous" ? (
				<Tooltip content={t("stats.source")}>{trigger}</Tooltip>
			) : (
				trigger
			)}
			<SelectContent>
				{items.map(({ value, label }) => (
					<SelectItem key={value} value={value}>
						{label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
