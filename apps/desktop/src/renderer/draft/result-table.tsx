import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { type Stat, StatIcon } from "../assets/stat-icon";
import { KdaLine } from "../kda-line";
import { ChampionItems, ChampionLevel } from "../match/champion-progress";
import { ChampionPortrait } from "./champion-portrait";
import { MultikillBadge, StealBadge } from "./result-badges";
import { ResultCrest } from "./result-crest";
import { csPerMinute, dpm, type GameResult, percent } from "./result-data";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";

const statIcons = {
	kda: "kda",
	cs: "cs",
	gold: "gold",
	damage: "damage",
} as const satisfies Record<string, Stat>;

const COLUMNS = [
	"kda",
	"cs",
	"csm",
	"gold",
	"damage",
	"dpm",
	"vision",
	"share",
	"gd15",
	"solo",
	"rating",
] as const;

/** The label of a column, heading each team's group (#510, #524). */
function ColumnLabel({ column }: { column: (typeof COLUMNS)[number] }) {
	const { t } = useTranslation();
	if (column === "vision")
		// The icon alone, named for screen readers and in the tooltip (#510).
		return (
			<Tooltip content={t("draft.result.stats.vision")}>
				<span className="flex items-center justify-center">
					<StatIcon stat="vision" size={16} />
					<span className="sr-only">{t("draft.result.stats.vision")}</span>
				</span>
			</Tooltip>
		);
	if (column === "share")
		// Short, with the full name in the tooltip (#524).
		return (
			<Tooltip content={t("draft.result.stats.share")}>
				<span>
					<span aria-hidden="true">{t("draft.result.stats.shareShort")}</span>
					<span className="sr-only">{t("draft.result.stats.share")}</span>
				</span>
			</Tooltip>
		);
	if (column === "gd15")
		// The pro-play name, with what it measures in the tooltip (#1300).
		return (
			<Tooltip content={t("draft.result.stats.gd15Long")}>
				<span>{t("draft.result.stats.gd15")}</span>
			</Tooltip>
		);
	if (column === "solo")
		return (
			<Tooltip content={t("draft.result.stats.solo")}>
				<span>
					<span aria-hidden="true">{t("draft.result.stats.soloShort")}</span>
					<span className="sr-only">{t("draft.result.stats.solo")}</span>
				</span>
			</Tooltip>
		);
	return (
		// The text is what sits over the values' centre: the icon hangs to its left (#1370).
		<span className="relative inline-block leading-none">
			{column in statIcons && (
				<span className="absolute top-1/2 right-full mr-0.5 flex -translate-y-1/2">
					<StatIcon
						stat={statIcons[column as keyof typeof statIcons]}
						size={16}
					/>
				</span>
			)}
			{t(`draft.result.stats.${column}`)}
		</span>
	);
}

/**
 * Every figure of the map (#1079): the ten players by team, with role,
 * champion icon and the game's numbers. Each team's header row names the
 * columns over its own players. The summary and the damage bars hold the
 * quick read; this holds the rest.
 */
export function StatsTable({
	game,
	sides,
}: {
	game: GameResult;
	sides: readonly ["blue" | "red", "blue" | "red"];
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const hasProgress = game.lines.some(
		(line) => line.level !== undefined || line.items !== undefined,
	);
	const grouped = new Intl.NumberFormat(i18n.language);
	const signed = new Intl.NumberFormat(i18n.language, {
		signDisplay: "exceptZero",
	});
	const tenths = new Intl.NumberFormat(i18n.language, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	});
	return (
		<table
			aria-label={t("draft.result.stats.name", { game: game.game })}
			className="w-full whitespace-nowrap text-[clamp(13px,0.85vw,18px)] tabular-nums"
		>
			{sides.map((side) => (
				<tbody key={side} aria-label={teamName(options, game[side])}>
					<tr className="border-line border-b bg-surface">
						<th scope="rowgroup" className="px-1.5 py-1 text-left align-middle">
							<span
								className={`flex items-center gap-2 ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
							>
								<ResultCrest team={game[side]} className="h-5 w-7" />
								{teamName(options, game[side])}
							</span>
						</th>
						{COLUMNS.map((column) => (
							<th
								key={column}
								scope="col"
								className={`${column in statIcons ? "px-3" : "px-1.5"} py-1 text-center align-middle font-normal text-muted`}
							>
								<ColumnLabel column={column} />
							</th>
						))}
						{hasProgress && (
							<th
								scope="col"
								className="px-1.5 py-1 text-center align-middle font-normal text-muted"
							>
								{t("draft.result.stats.progress")}
							</th>
						)}
					</tr>
					{game.lines
						.filter((line) => line.side === side)
						// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
						.map((line) => (
							<tr key={line.player} className="border-line border-b">
								<th scope="row" className="px-1.5 py-1 text-left font-semibold">
									<span
										className={`flex items-center gap-1.5 whitespace-nowrap ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
									>
										<Tooltip content={t(`draft.roles.role.${line.role}`)}>
											<span className="flex">
												<GameRoleIcon role={line.role} size={16} />
												<span className="sr-only">
													{t(`draft.roles.role.${line.role}`)}
												</span>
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
									<KdaLine line={line} />
								</td>
								<td className="px-1.5 py-1 text-center">
									{line.cs === undefined ? "—" : grouped.format(line.cs)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{line.cs === undefined
										? "—"
										: tenths.format(csPerMinute(line.cs, game.duration))}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.gold)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.damage)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(dpm(line.damage, game.duration))}
								</td>
								<td className="px-1.5 py-1 text-center">
									{grouped.format(line.vision)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{t("draft.result.percent", {
										value: percent(line.participation),
									})}
								</td>
								<td className="px-1.5 py-1 text-center">
									{line.gd15 === undefined ? "—" : signed.format(line.gd15)}
								</td>
								<td className="px-1.5 py-1 text-center">
									{line.soloKills === undefined
										? "—"
										: grouped.format(line.soloKills)}
								</td>
								<td className="px-1.5 py-1 text-center font-bold">
									{line.rating}
								</td>
								{hasProgress && (
									<td className="px-1.5 py-1">
										<span className="grid grid-cols-[2rem_auto] items-center justify-center gap-2">
											<span className="text-center">
												{line.level !== undefined && (
													<ChampionLevel level={line.level} />
												)}
											</span>
											{line.items !== undefined && (
												<ChampionItems
													items={line.items}
													champion={line.champion}
													role={line.role}
												/>
											)}
										</span>
									</td>
								)}
							</tr>
						))}
				</tbody>
			))}
		</table>
	);
}
