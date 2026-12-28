import {
	bestInRow,
	MIN_GAMES,
	PLAYER_STATS,
	type PlayerStatLine,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import {
	type CardGroup,
	type CardItem,
	playerGroups,
	sentences,
	statGroups,
} from "./card/card-groups";
import { missingStats } from "./card/chart";
import type { DatabasePlayer } from "./database-filters";
import type { ShownStat } from "./stat-format";
import type { StatSeason, useStatText } from "./stat-text";

export const colors = ["action", "warn", "series-3", "series-4"].map(
	(name) => `var(--color-${name})`,
);

const pendingCell = (index: number) => ({
	color: colors[index] ?? "",
	value: null,
	figure: "",
	detail: "",
	best: false,
});

export interface Column {
	player: DatabasePlayer;
	line: PlayerStatLine | undefined;
	groups: CardGroup[];
	missing: string | undefined;
	pending?: boolean;
}

export function comparisonColumn(
	player: DatabasePlayer,
	stats: boolean,
	line: PlayerStatLine | undefined,
	season: StatSeason,
	text: ReturnType<typeof useStatText>,
	t: Translate,
	pending: boolean,
): Column {
	if (!stats)
		return {
			player,
			line: undefined,
			missing: undefined,
			groups: playerGroups(
				player,
				undefined,
				{ people: [], mean: undefined, who: "", label: "" },
				t,
			),
		};
	if (pending)
		return { player, line: undefined, groups: [], pending, missing: undefined };
	return {
		player,
		line,
		groups: line ? statGroups(line, undefined, text, t) : [],
		missing: missingStats(line, season, text, t),
	};
}

/** Shares arrive in hundredths of a percent and display one decimal. */
function rankedValue(line: PlayerStatLine | undefined, key: ShownStat) {
	if (!line || line.stats[key].sample < MIN_GAMES || key === "soloKills")
		return null;
	const { value } = line.stats[key];
	return value !== null && PLAYER_STATS[key].scale === 10_000
		? Math.round(value / 10)
		: value;
}

export function comparisonGroups(
	columns: Column[],
	stats: boolean,
	t: Translate,
) {
	const template = columns.find((col) => col.groups.length)?.groups ?? [];
	return template.map((group, g) => ({
		...group,
		average: null,
		items: group.items.map((item, i): CardItem => {
			const key = item.key as ShownStat;
			const cells = columns.map((col) => col.groups[g]?.items[i]);
			const values = columns.map((col, index) =>
				stats ? rankedValue(col.line, key) : (cells[index]?.value ?? null),
			);
			const best = bestInRow(stats ? PLAYER_STATS[key].better : "high", values);
			const series = columns.map(({ player, missing, pending }, index) => {
				if (pending) return pendingCell(index);
				const cell = cells[index];
				const figure = cell?.figure ?? "—";
				return {
					color: colors[index] ?? "",
					value: cell?.value ?? null,
					figure,
					detail: sentences([
						t("draft.board.averageValue", {
							name: player.handle,
							value: figure,
						}),
						cell?.place ?? missing,
						cell?.estimated,
						...(cell?.notes ?? []),
					]),
					best: best[index] ?? false,
					estimated: stats && cell?.estimated !== undefined,
				};
			});
			return { ...item, series };
		}),
	}));
}

/** One spoke per area. Each player's mean uses only their available figures. */
export function areaWheel(
	groups: readonly CardGroup[],
	columns: readonly Column[],
	t: Translate,
): CardGroup[] {
	return groups.map((group, area) => {
		const series = columns.map(
			({ player, missing, groups, pending }, index) => {
				if (pending) return pendingCell(index);
				const values = group.items.flatMap((item) => {
					const value = item.series?.[index]?.value;
					return value == null ? [] : [value];
				});
				const value = values.length
					? Math.round(values.reduce((sum, n) => sum + n, 0) / values.length)
					: null;
				const figure = String(value ?? "—");
				const reason = missing ?? groups[area]?.items[0]?.place;
				return {
					color: colors[index] ?? "",
					value,
					figure,
					best: false,
					detail: t("draft.board.averageValue", {
						name: player.handle,
						value:
							value === null ? (reason ?? t("stats.reason.no-data")) : figure,
					}),
				};
			},
		);
		return {
			...group,
			items: [
				{
					key: group.key,
					name: group.name,
					full: group.name,
					what: "",
					value: null,
					figure: "",
					notes: [],
					series,
				},
			],
		};
	});
}
