import { Award } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChampionTeam } from "./history-view";

/** What the champions were the best of. */
export type Period = "tournament" | "split";

function awardOf(
	player: string,
	{ mvp, finalMvp }: Pick<ChampionTeam, "mvp" | "finalMvp">,
	period: Period,
) {
	if (player === mvp)
		return player === finalMvp ? (`${period}Final` as const) : period;
	return player === finalMvp ? "final" : null;
}

/** The medal of `player` and what it is for; nothing for the others. */
export function BestLine({
	player,
	champions,
	period,
}: {
	player: string;
	champions: ChampionTeam;
	period: Period;
}) {
	const { t } = useTranslation();
	const award = awardOf(player, champions, period);
	return (
		award && (
			<span className="flex items-center gap-1 text-[13px] text-muted leading-tight">
				<Award
					aria-hidden="true"
					size={15}
					strokeWidth={2.3}
					className="shrink-0 text-warn"
				/>
				{t(`history.mvp.${award}`)}
			</span>
		)
	);
}
