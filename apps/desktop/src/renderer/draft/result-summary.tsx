import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MapIcon } from "../assets/map-icon";
import { StatIcon } from "../assets/stat-icon";
import { ResultCrest } from "./result-crest";
import type { GameResult } from "./result-data";
import { teamName, useSeriesOptions } from "./session";

type Side = "blue" | "red";

const sum = (game: GameResult, side: Side) =>
	game.lines
		.filter((line) => line.side === side)
		.reduce((total, line) => total + line.gold, 0);

/**
 * The team summary of the broadcasts (#1080): each team's logo and name on its
 * side, a label with its icon in the middle and the two values face to face,
 * the higher one standing out in its side's colour.
 */
const icons = { towers: "tower", dragons: "dragon", barons: "baron" } as const;

export function TeamSummary({
	game,
	sides,
}: {
	game: GameResult;
	sides: readonly [Side, Side];
}) {
	const [first, second] = sides;
	const { objectives } = game;
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const grouped = new Intl.NumberFormat(i18n.language);
	const rows: {
		key: "kills" | "gold" | "towers" | "dragons" | "barons";
		icon: ReactNode;
		blue: number;
		red: number;
	}[] = [
		{
			key: "kills",
			icon: <StatIcon stat="kda" size={18} />,
			blue: game.kills.blue,
			red: game.kills.red,
		},
		{
			key: "gold",
			icon: <StatIcon stat="gold" size={18} />,
			blue: sum(game, "blue"),
			red: sum(game, "red"),
		},
		...(objectives
			? (["towers", "dragons", "barons"] as const).map((key) => ({
					key,
					icon: <MapIcon kind={icons[key]} size="size-[18px]" />,
					blue: objectives.blue[key],
					red: objectives.red[key],
				}))
			: []),
	];
	const head = (side: Side, left: boolean) => (
		<th
			scope="col"
			className={`px-1.5 py-0.5 font-semibold ${left ? "text-left" : "text-right"} ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
		>
			<span
				className={`flex items-center gap-2 ${left ? "" : "flex-row-reverse"}`}
			>
				<ResultCrest team={game[side]} className="h-5 w-7" />
				{teamName(options, game[side])}
			</span>
		</th>
	);
	const value = (side: Side, left: boolean, mine: number, theirs: number) => (
		<td
			className={`px-2 py-0.5 align-middle text-[1.1em] leading-none ${left ? "text-right" : "text-left"}`}
		>
			<span
				{...(mine > theirs ? { "data-lead": "" } : {})}
				className={
					mine > theirs
						? `font-bold ${side === "blue" ? "text-side-blue" : "text-side-red"}`
						: "text-muted"
				}
			>
				{grouped.format(mine)}
			</span>
		</td>
	);
	return (
		<table
			aria-label={t("draft.result.summary.name")}
			className="mt-1 w-full table-fixed tabular-nums"
		>
			<colgroup>
				<col className="w-[38%]" />
				<col className="w-[24%]" />
				<col className="w-[38%]" />
			</colgroup>
			<thead className="bg-surface">
				<tr>
					{head(first, true)}
					<td />
					{head(second, false)}
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.key} className="border-line border-b">
						{value(first, true, row[first], row[second])}
						<th
							scope="row"
							className="px-1 py-0.5 text-center align-middle font-normal text-muted leading-none"
						>
							<Tooltip
								content={
									row.key === "gold"
										? t("draft.result.stats.gold")
										: t(`draft.result.summary.${row.key}`)
								}
							>
								<span
									// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
									tabIndex={0}
									className="flex items-center justify-center"
								>
									{row.icon}
									<span className="sr-only">
										{row.key === "gold"
											? t("draft.result.stats.gold")
											: t(`draft.result.summary.${row.key}`)}
									</span>
								</span>
							</Tooltip>
						</th>
						{value(second, false, row[second], row[first])}
					</tr>
				))}
			</tbody>
		</table>
	);
}
