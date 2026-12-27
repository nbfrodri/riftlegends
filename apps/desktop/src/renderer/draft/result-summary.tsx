import type { Drake } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DrakeIcon } from "../assets/drake-icon";
import { MapIcon } from "../assets/map-icon";
import { StatIcon } from "../assets/stat-icon";
import { capitalize } from "../capitalize";
import { typesText } from "../match/drake-causes";
import { ResultCrest } from "./result-crest";
import type { GameResult } from "./result-data";
import { teamName, useSeriesOptions } from "./session";

type Side = "blue" | "red";

const sum = (game: GameResult, side: Side) =>
	game.lines
		.filter((line) => line.side === side)
		.reduce((total, line) => total + line.gold, 0);

/**
 * The team summary of the broadcasts (#1080): each team's logo on its
 * side (the name in its tooltip, #1202), a label with its icon in the middle and the two values face to face,
 * the higher one standing out in its side's colour.
 */
const icons = { towers: "tower", dragons: "dragon", barons: "baron" } as const;

/** The types of a side's dragons (#913), one icon each, named in its tooltip. */
function DrakeTypes({ drakes }: { drakes: readonly Drake[] }) {
	const { t, i18n } = useTranslation();
	const types = typesText(drakes, t, new Intl.ListFormat(i18n.language));
	return (
		<Tooltip
			heading={t("draft.result.summary.dragons")}
			content={capitalize(types, i18n.language)}
		>
			<span
				// Not `focusable`: its description would repeat the hidden types.
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
				tabIndex={0}
				// The icons never make the row taller than the others.
				className="-my-1 inline-flex items-center gap-1 text-[0.95em] text-text"
			>
				{drakes.map((drake, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: one icon per dragon, in the order taken.
					<DrakeIcon key={i} drake={drake} />
				))}
				<span className="sr-only">{types}</span>
			</span>
		</Tooltip>
	);
}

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
	// The logo and name sit centred over the team's column of values.
	const head = (side: Side) => (
		<th
			scope="col"
			className={`px-1.5 py-0.5 text-center font-semibold ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
		>
			{/* Only the logo; the name is in its Caja tooltip and for screen readers (#1202 review). */}
			<span className="flex items-center justify-center">
				<ResultCrest team={game[side]} className="h-5 w-7" />
				<span className="sr-only">{teamName(options, game[side])}</span>
			</span>
		</th>
	);
	/** The figure keeps the middle of its column, whatever goes on its sides. */
	const value = (row: (typeof rows)[number], side: Side) => {
		const lead = row[side] > row[side === "blue" ? "red" : "blue"];
		// The dragons' row also says their types and the soul (#913).
		const { drakes = [], soul } =
			(row.key === "dragons" && objectives?.[side]) || {};
		const colour = side === "blue" ? "text-side-blue" : "text-side-red";
		return (
			<td className="px-2 py-0.5 text-center align-middle text-[1.1em] leading-none">
				<span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-1.5">
					<span className="flex justify-end">
						{drakes.length > 0 && <DrakeTypes drakes={drakes} />}
					</span>
					<span
						data-value
						{...(lead ? { "data-lead": "" } : {})}
						className={lead ? `font-bold ${colour}` : "text-muted"}
					>
						{grouped.format(row[side])}
					</span>
					{soul && (
						<span
							className={`whitespace-nowrap text-left font-semibold text-[0.85em] ${colour}`}
						>
							{t(`draft.match.drake.soulTitle.${soul}`)}
						</span>
					)}
				</span>
			</td>
		);
	};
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
					{head(first)}
					<td />
					{head(second)}
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.key} className="border-line border-b">
						{value(row, first)}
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
						{value(row, second)}
					</tr>
				))}
			</tbody>
		</table>
	);
}
