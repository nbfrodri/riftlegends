import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { kdaRatio } from "./competition/team/team-text";

/**
 * The K/D/A of one game, as retransmissions write it, with its KDA ratio in
 * the tooltip; the totals of many games show the ratio instead (#1729).
 */
export function KdaLine({
	line,
}: {
	line: { kills: number; deaths: number; assists: number };
}) {
	const { t, i18n } = useTranslation();
	return (
		<Tooltip
			heading={t("stats.name.kda")}
			content={kdaRatio(line, i18n.language)}
		>
			<span>
				{line.kills}/{line.deaths}/{line.assists}
			</span>
		</Tooltip>
	);
}
