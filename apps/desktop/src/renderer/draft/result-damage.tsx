import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { KdaLine } from "../kda-line";
import { ChampionPortrait } from "./champion-portrait";
import { MultikillBadge, StealBadge } from "./result-badges";
import { ResultCrest } from "./result-crest";
import { dpm, type GameResult } from "./result-data";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";

const COLUMNS =
	"grid grid-cols-[1.1rem_1.5rem_minmax(0,14rem)_3.8rem_minmax(0,1fr)_3.8rem_3.4rem] items-center gap-x-3";

/**
 * Damage to champions (#1080): a group per team, each under its logo and name
 * with the column labels, and a bar per player as long as its share of the
 * game's biggest, with the damage and the DPM after it. The block takes the
 * height the panel has: the rows share it out.
 */
export function DamageBars({
	game,
	sides,
}: {
	game: GameResult;
	sides: readonly ["blue" | "red", "blue" | "red"];
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const grouped = new Intl.NumberFormat(i18n.language);
	const max = Math.max(1, ...game.lines.map((line) => line.damage));
	return (
		<section className="mt-1.5 flex min-h-0 flex-1 flex-col">
			<h3 className="font-semibold text-[12px] short:sr-only text-muted uppercase tracking-[0.055em]">
				{t("draft.result.damage.title")}
			</h3>
			<ol
				aria-label={t("draft.result.damage.name")}
				className="mt-1 grid flex-1 grid-rows-[auto_repeat(5,1fr)_auto_repeat(5,1fr)] content-between"
			>
				{sides.flatMap((side, group) => {
					const blue = side === "blue";
					const color = blue ? "text-side-blue" : "text-side-red";
					return [
						<li
							key={`head-${side}`}
							role="presentation"
							data-team-head
							className={`${COLUMNS} border-line border-b pb-0.5 text-[0.85em] ${group === 1 ? "mt-4 short:mt-2" : "mt-2 short:mt-1"}`}
						>
							<span
								className={`col-span-3 flex min-w-0 items-center gap-2 text-[1.1em] font-semibold ${color}`}
							>
								<ResultCrest team={game[side]} className="h-5 w-7" />
								<span className="truncate">
									{teamName(options, game[side])}
								</span>
							</span>
							<span data-col="kda" className="text-center text-muted">
								{t("draft.result.stats.kda")}
							</span>
							<span />
							<span data-col="damage" className="text-center text-muted">
								{t("draft.result.stats.damage")}
							</span>
							<span data-col="dpm" className="text-center text-muted">
								{t("draft.result.stats.dpm")}
							</span>
						</li>,
						...game.lines
							.filter((line) => line.side === side)
							.map((line) => {
								const handle =
									playerProfile(options, line.player)?.handle ?? line.player;
								return (
									<li
										key={line.player}
										className={`${COLUMNS} py-0 leading-[1.15]`}
									>
										<span className={`flex ${color}`}>
											<GameRoleIcon role={line.role} size={16} />
										</span>
										{/* Smaller on short windows, to keep the block in the height. */}
										<span className="flex short:[&_[role=img]]:size-5 short:[&_[role=img]]:text-[8px]">
											<ChampionPortrait
												id={line.champion}
												label={championLabel(options, line.champion)}
												size="compact"
											/>
										</span>
										<span
											className={`flex min-w-0 items-center gap-1 font-semibold ${color}`}
										>
											<span className="truncate">{handle}</span>
											<MultikillBadge
												streaks={game.multikills}
												player={line.player}
											/>
											<StealBadge game={game} player={line.player} />
										</span>
										<span
											data-col="kda"
											className="text-center text-[0.85em] text-muted"
										>
											<KdaLine line={line} />
										</span>
										<span className="flex">
											<span
												data-bar
												data-side={line.side}
												style={{
													width: `${Math.round((100 * line.damage) / max)}%`,
												}}
												className={`h-[0.7em] ${blue ? "bg-side-blue" : "bg-side-red"}`}
											/>
										</span>
										<span
											data-col="damage"
											className="text-center font-semibold tabular-nums"
										>
											{grouped.format(line.damage)}
										</span>
										<span
											data-col="dpm"
											className="text-center text-muted tabular-nums"
										>
											{grouped.format(dpm(line.damage, game.duration))}
										</span>
									</li>
								);
							}),
					];
				})}
			</ol>
		</section>
	);
}
