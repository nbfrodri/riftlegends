import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { type Stat, StatIcon } from "../assets/stat-icon";
import { ChampionPortrait } from "./champion-portrait";
import { MultikillBadge, StealBadge } from "./result-badges";
import { ResultCrest } from "./result-crest";
import { type GameResult, percent } from "./result-data";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";

const statIcons = {
	kda: "kda",
	gold: "gold",
	damage: "damage",
} as const satisfies Record<string, Stat>;

const HEADERS = ["player", "kda", "gold", "damage", "vision", "share"] as const;

/**
 * Every figure of the map (#1079): the ten players by team, blue first, with
 * role, champion icon and the game's numbers. The summary and the damage bars
 * hold the quick read; this holds the rest.
 */
export function StatsTable({ game }: { game: GameResult }) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const grouped = new Intl.NumberFormat(i18n.language);
	return (
		<table
			aria-label={t("draft.result.stats.name", { game: game.game })}
			className="w-full whitespace-nowrap text-[clamp(13px,0.85vw,18px)] tabular-nums"
		>
			<thead className="bg-surface text-muted">
				<tr>
					{HEADERS.map((key, i) => (
						<th
							key={key}
							scope="col"
							className={`px-1.5 py-1 font-normal ${i === 0 ? "text-left" : "text-center"}`}
						>
							{key === "vision" ? (
								// The icon alone, named for screen readers and in the tooltip (#510).
								<Tooltip content={t("draft.result.stats.vision")}>
									<span className="inline-flex items-center">
										<StatIcon stat="vision" size={16} />
										<span className="sr-only">
											{t("draft.result.stats.vision")}
										</span>
									</span>
								</Tooltip>
							) : key === "share" ? (
								// Short, with the full name in the tooltip (#524).
								<Tooltip content={t("draft.result.stats.share")}>
									<span>
										<span aria-hidden="true">
											{t("draft.result.stats.shareShort")}
										</span>
										<span className="sr-only">
											{t("draft.result.stats.share")}
										</span>
									</span>
								</Tooltip>
							) : (
								<span className="inline-flex items-center gap-0.5">
									{key in statIcons && (
										<StatIcon
											stat={statIcons[key as keyof typeof statIcons]}
											size={16}
										/>
									)}
									{t(`draft.result.stats.${key}`)}
								</span>
							)}
						</th>
					))}
					<th scope="col" className="px-1.5 py-1 text-center font-normal">
						{t("draft.result.stats.rating")}
					</th>
				</tr>
			</thead>
			{(["blue", "red"] as const).map((side) => (
				<tbody key={side} aria-label={teamName(options, game[side])}>
					<tr className="border-line border-b bg-surface">
						<th
							scope="rowgroup"
							colSpan={7}
							className="px-1.5 py-0.5 text-left"
						>
							<span
								className={`flex items-center gap-2 ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
							>
								<ResultCrest team={game[side]} className="h-5 w-7" />
								{teamName(options, game[side])}
							</span>
						</th>
					</tr>
					{game.lines
						.filter((line) => line.side === side)
						.map((line) => (
							<tr key={line.player} className="border-line border-b">
								<th scope="row" className="px-1.5 py-1 text-left font-semibold">
									<span
										className={`flex items-center gap-1.5 whitespace-nowrap ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
									>
										<Tooltip content={t(`draft.roles.role.${line.role}`)}>
											<span className="flex">
												<GameRoleIcon role={line.role} size={16} />
											</span>
										</Tooltip>
										<ChampionPortrait
											id={line.champion}
											label={championLabel(options, line.champion)}
											size="compact"
										/>
										<span>
											{playerProfile(options, line.player)?.handle ??
												line.player}
										</span>
										<MultikillBadge
											streaks={game.multikills}
											player={line.player}
										/>
										<StealBadge game={game} player={line.player} />
									</span>
								</th>
								<td className="px-1.5 py-1 text-center">
									{line.kills}/{line.deaths}/{line.assists}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.gold)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.damage)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.vision)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{t("draft.result.percent", {
										value: percent(line.participation),
									})}
								</td>
								<td className="px-1.5 py-1 text-center font-bold">
									{line.rating}
								</td>
							</tr>
						))}
				</tbody>
			))}
		</table>
	);
}
