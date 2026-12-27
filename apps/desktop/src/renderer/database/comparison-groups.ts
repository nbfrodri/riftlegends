import {
	bestInRow,
	PLAYER_STATS,
	type PlayerAttribute,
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

export interface Column {
	player: DatabasePlayer;
	line: PlayerStatLine | undefined;
	groups: CardGroup[];
	missing: string | undefined;
}

export function comparisonColumn(
	player: DatabasePlayer,
	stats: boolean,
	line: PlayerStatLine | undefined,
	season: StatSeason,
	text: ReturnType<typeof useStatText>,
	t: Translate,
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
	return {
		player,
		line,
		groups: line ? statGroups(line, undefined, season, text, t) : [],
		missing: missingStats(line, season, text, t),
	};
}

/** The row compares raw results. Only the wheel compares percentiles. */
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
				stats
					? (col.line?.stats[key].value ?? null)
					: (cells[index]?.value ?? null),
			);
			const best = bestInRow(stats ? PLAYER_STATS[key].better : "high", values);
			const series = columns.map(({ player, missing }, index) => {
				const cell = cells[index];
				const range = player.ranges?.[item.key as PlayerAttribute];
				const figure = cell?.figure ?? "—";
				const spoken = range ? t("compare.range", range) : figure;
				return {
					color: colors[index] ?? "",
					value: cell?.value ?? null,
					figure,
					detail: sentences([
						t("draft.board.averageValue", {
							name: player.handle,
							value: spoken,
						}),
						cell?.place ?? missing,
						cell?.estimated,
						...(cell?.notes ?? []),
					]),
					best: best[index] ?? false,
				};
			});
			return { ...item, series };
		}),
	}));
}
