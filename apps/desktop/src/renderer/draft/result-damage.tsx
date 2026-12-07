import { useTranslation } from "react-i18next";
import { ChampionPortrait } from "./champion-portrait";
import { MultikillBadge, StealBadge } from "./result-badges";
import type { GameResult } from "./result-data";
import { championLabel, playerProfile, useSeriesOptions } from "./session";

/**
 * Damage to champions (#1080): a bar per player, blue's five then red's, each
 * as long as its share of the game's biggest, with the figure after it.
 */
export function DamageBars({ game }: { game: GameResult }) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const grouped = new Intl.NumberFormat(i18n.language);
	const lines = [
		...game.lines.filter((line) => line.side === "blue"),
		...game.lines.filter((line) => line.side === "red"),
	];
	const max = Math.max(1, ...lines.map((line) => line.damage));
	return (
		<section className="mt-1.5 min-h-0">
			<h3 className="font-semibold text-[12px] short:sr-only text-muted uppercase tracking-[0.055em]">
				{t("draft.result.damage.title")}
			</h3>
			<ol aria-label={t("draft.result.damage.name")} className="mt-1">
				{lines.map((line, i) => {
					const blue = line.side === "blue";
					const handle =
						playerProfile(options, line.player)?.handle ?? line.player;
					return (
						<li
							key={line.player}
							className={`grid grid-cols-[1.4rem_minmax(0,12rem)_4.2rem_minmax(0,1fr)_3.6rem] items-center gap-x-2 py-0 leading-[1.15] ${i === 5 ? "mt-1" : ""}`}
						>
							<ChampionPortrait
								id={line.champion}
								label={championLabel(options, line.champion)}
								size="compact"
							/>
							<span
								className={`flex min-w-0 items-center gap-1 font-semibold ${blue ? "text-side-blue" : "text-side-red"}`}
							>
								<span className="truncate">{handle}</span>
								<MultikillBadge
									streaks={game.multikills}
									player={line.player}
								/>
								<StealBadge game={game} player={line.player} />
							</span>
							<span className="text-[0.85em] text-muted">
								{line.kills}/{line.deaths}/{line.assists}
							</span>
							<span className="flex">
								<span
									data-bar
									data-side={line.side}
									style={{ width: `${Math.round((100 * line.damage) / max)}%` }}
									className={`h-[0.7em] ${blue ? "bg-side-blue" : "bg-side-red"}`}
								/>
							</span>
							<span className="text-right font-semibold tabular-nums">
								{grouped.format(line.damage)}
							</span>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
